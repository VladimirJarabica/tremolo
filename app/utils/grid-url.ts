// Pure URL (de)serialization for the home grid's browser-only filter state
// (consumed by app/hooks/use-grid-filters.ts). Kept free of React/DOM so it
// is unit-testable (grid-url.test.ts).
//
// Semantics (matching the previous useSearchParamsState behavior):
// - A filter at its default value is OMITTED from the URL (search "", meter
//   "", tempoRange "", scale "", orderBy "createdAt", page "1").
// - Parsing falls back to defaults for missing, URL-encoding-aside invalid,
//   or unknown values (meter/scale/tempoRange are validated against the
//   known enums/ranges so an unknown value can never crash the grid's
//   filters; `page` is clamped at use — see clampPage).
// - Non-grid params in the URL are preserved untouched.

import { Meter, Scale } from "@/be/db/enums";

export type GridFilterKey =
  | "search"
  | "meter"
  | "tempoRange"
  | "scale"
  | "orderBy"
  | "page";

export interface GridFilters {
  search: string;
  meter: string;
  tempoRange: string;
  scale: string;
  orderBy: "createdAt" | "title";
  page: string;
}

export const DEFAULT_GRID_FILTERS: GridFilters = {
  search: "",
  meter: "",
  tempoRange: "",
  scale: "",
  orderBy: "createdAt",
  page: "1",
};

const GRID_KEYS: GridFilterKey[] = [
  "search",
  "meter",
  "tempoRange",
  "scale",
  "orderBy",
  "page",
];

const METERS = new Set<string>(Object.values(Meter));
const SCALES = new Set<string>(Object.values(Scale));
const TEMPO_RANGES = new Set(["slow", "medium", "fast"]);

/** Keep a param only when it is one of the allowed values, else the default "". */
const pickValid = (value: string | null, allowed: Set<string>): string =>
  value !== null && allowed.has(value) ? value : "";

export function parseGridFilters(search: string): GridFilters {
  const params = new URLSearchParams(search);
  return {
    search: params.get("search") ?? "",
    meter: pickValid(params.get("meter"), METERS),
    tempoRange: pickValid(params.get("tempoRange"), TEMPO_RANGES),
    scale: pickValid(params.get("scale"), SCALES),
    orderBy: params.get("orderBy") === "title" ? "title" : "createdAt",
    page: params.get("page") ?? "1",
  };
}

/** URL representation of one filter; null removes the param. */
export function serializeGridFilter(
  key: GridFilterKey,
  value: string,
): string | null {
  switch (key) {
    case "orderBy":
      return value === "createdAt" ? null : value;
    case "page":
      return value === "1" ? null : value;
    default:
      return value === "" ? null : value;
  }
}

/**
 * Replace the grid params in `currentSearch` with `filters`, preserving all
 * other params. Returns the bare query string ("" when empty).
 */
export function gridFiltersToSearch(
  currentSearch: string,
  filters: GridFilters,
): string {
  const params = new URLSearchParams(currentSearch);
  for (const key of GRID_KEYS) {
    const value = serializeGridFilter(key, filters[key]);
    if (value === null) {
      params.delete(key);
    } else {
      params.set(key, value);
    }
  }
  return params.toString();
}

/** Clamp the raw `page` param to 1..maxPage (invalid/NaN/oversized → 1 or the last page). */
export function clampPage(page: string, maxPage: number): number {
  const parsed = parseInt(page, 10) || 1;
  return Math.min(Math.max(parsed, 1), Math.max(1, maxPage));
}
