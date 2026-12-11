"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  DEFAULT_GRID_FILTERS,
  gridFiltersToSearch,
  parseGridFilters,
  type GridFilterKey,
  type GridFilters,
} from "@/app/utils/grid-url";

/**
 * The home grid's filter/sort/page state as pure client state, mirrored to
 * the URL so a refresh (or shared link) restores it.
 *
 * Deliberately avoids `useSearchParams`/`useRouter`: on a static/ISR page
 * those force a client-side-rendering bailout (the grid would be missing
 * from the prerendered HTML).
 *
 * - Server + first client render: defaults (no hydration mismatch).
 * - After mount, the URL's filters are applied once — the restored search
 *   filters immediately (no debounce anywhere).
 * - `setFilter` updates state immediately and resets `page` to "1" when a
 *   filter changes.
 * - State changes are mirrored to the URL with `history.replaceState` on
 *   the next effect tick: no navigation, no RSC request, no history entry,
 *   no popstate. Back/forward is left to Next's router, which remounts the
 *   page and re-seeds from the URL.
 */
export function useGridFilters() {
  const [filters, setFilters] = useState<GridFilters>(DEFAULT_GRID_FILTERS);
  // The write effect's first run happens before the seed's re-render —
  // writing then would briefly wipe the restored URL params. Skip it.
  const skipInitialWrite = useRef(true);

  // Seed from the URL once after mount (refresh / shared link).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- applying external (URL) state once after hydration is the intended restore pass
    setFilters(parseGridFilters(window.location.search));
  }, []);

  const setFilter = useCallback(
    <K extends GridFilterKey>(key: K, value: GridFilters[K]) => {
      setFilters((prev) => {
        const next: GridFilters = { ...prev, [key]: value };
        // Changing any filter returns the user to the first page.
        if (key !== "page" && prev.page !== "1") {
          next.page = "1";
        }
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (skipInitialWrite.current) {
      skipInitialWrite.current = false;
      return;
    }
    const search = gridFiltersToSearch(window.location.search, filters);
    const url =
      window.location.pathname +
      (search ? `?${search}` : "") +
      window.location.hash;
    window.history.replaceState(window.history.state, "", url);
  }, [filters]);

  return { filters, setFilter };
}
