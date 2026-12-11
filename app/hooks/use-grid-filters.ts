"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  DEFAULT_GRID_FILTERS,
  gridFiltersToSearch,
  parseGridFilters,
  searchEquals,
  type GridFilterKey,
  type GridFilters,
} from "@/app/utils/grid-url";

const URL_WRITE_DEBOUNCE_MS = 300;

/**
 * The home grid's filter/sort/page state as pure client state, mirrored to
 * the URL so a refresh (or shared link) restores it.
 *
 * Deliberately avoids `useSearchParams`/`useRouter`: on a static/ISR page
 * those force a client-side-rendering bailout (the grid would be missing
 * from the prerendered HTML), and Next's patched `history.replaceState`
 * re-renders every `useSearchParams` consumer on each write.
 *
 * - Server + first client render: defaults (no hydration mismatch).
 * - On mount and on popstate, `window.location.search` is applied and
 *   `restoredCount` is bumped **in the same state update**, so callers can
 *   apply restored values synchronously (SheetGrid uses this to show the
 *   restored search without waiting for its own 500 ms debounce).
 * - `setFilter` updates state immediately — filtering happens in the
 *   caller's `useMemo`, no navigation/network — and resets `page` to "1"
 *   when a filter changes.
 * - The URL is mirrored ~300 ms later via `history.replaceState`, which
 *   preserves other params and fires no navigation, no RSC request, and no
 *   popstate. The write is skipped when the query would not change.
 */
export function useGridFilters() {
  const [filters, setFilters] = useState<GridFilters>(DEFAULT_GRID_FILTERS);
  // Bumped together with every URL restore (mount, popstate) — see above.
  const [restoredCount, setRestoredCount] = useState(0);
  const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore the URL's filters after hydration (initial load or refresh).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- applying external (URL) state once after hydration is the intended restore pass
    setFilters(parseGridFilters(window.location.search));
    setRestoredCount((count) => count + 1);
  }, []);

  // Back/forward: re-read the URL instead of navigating. Also cancel any
  // pending debounced write so it cannot clobber the navigated-to URL.
  useEffect(() => {
    const onPopState = () => {
      if (writeTimer.current !== null) {
        clearTimeout(writeTimer.current);
        writeTimer.current = null;
      }
      setFilters(parseGridFilters(window.location.search));
      setRestoredCount((count) => count + 1);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      if (writeTimer.current !== null) {
        clearTimeout(writeTimer.current);
        writeTimer.current = null;
      }
    };
  }, []);

  const setFilter = useCallback(
    <K extends GridFilterKey>(key: K, value: GridFilters[K]) => {
      setFilters((prev) => {
        const next: GridFilters = { ...prev, [key]: value };
        // Changing any filter returns the user to the first page (the
        // previous useSearchParamsState-based behavior).
        if (key !== "page" && prev.page !== "1") {
          next.page = "1";
        }
        return next;
      });
    },
    [],
  );

  // Mirror state to the URL, debounced. The cleanup on every filters change
  // also makes the pre-restore write (mount, defaults) harmless: the restore
  // re-render reschedules the write with the restored filters before the
  // timer ever fires.
  useEffect(() => {
    writeTimer.current = setTimeout(() => {
      writeTimer.current = null;
      const search = gridFiltersToSearch(window.location.search, filters);
      // Skip when the query would not change — no history touch on load or
      // popstate restores.
      if (searchEquals(search, window.location.search.replace(/^\?/, ""))) {
        return;
      }
      const url =
        window.location.pathname +
        (search ? `?${search}` : "") +
        window.location.hash;
      window.history.replaceState(window.history.state, "", url);
    }, URL_WRITE_DEBOUNCE_MS);
    return () => {
      if (writeTimer.current !== null) {
        clearTimeout(writeTimer.current);
        writeTimer.current = null;
      }
    };
  }, [filters]);

  return { filters, setFilter, restoredCount };
}
