import { describe, expect, it } from "vitest";

import {
  DEFAULT_GRID_FILTERS,
  clampPage,
  gridFiltersToSearch,
  parseGridFilters,
  serializeGridFilter,
  type GridFilters,
} from "./grid-url";

describe("parseGridFilters", () => {
  it("returns defaults for an empty query", () => {
    expect(parseGridFilters("")).toEqual(DEFAULT_GRID_FILTERS);
  });

  it("invalid params fall back to defaults instead of crashing the grid", () => {
    expect(parseGridFilters("?tempoRange=foo&meter=m_9_8&scale=Qq&orderBy=bogus")).toEqual(
      DEFAULT_GRID_FILTERS,
    );
    expect(parseGridFilters("?tempoRange=fast&meter=m_4_4&scale=Am&orderBy=title").orderBy).toBe(
      "title",
    );
  });
});

describe("clampPage", () => {
  it("clamps invalid, negative, and oversized pages", () => {
    expect(clampPage("abc", 3)).toBe(1);
    expect(clampPage("-3", 3)).toBe(1);
    expect(clampPage("999", 3)).toBe(3);
    expect(clampPage("2", 3)).toBe(2);
    expect(clampPage("2", 0)).toBe(1); // empty list → single page
  });
});

describe("gridFiltersToSearch", () => {
  it("drops defaults and keeps other values, preserving unrelated params", () => {
    const filters: GridFilters = {
      ...DEFAULT_GRID_FILTERS,
      search: "foo",
      page: "3",
    };
    expect(gridFiltersToSearch("?utm_source=newsletter", filters)).toBe(
      "utm_source=newsletter&search=foo&page=3",
    );
    expect(gridFiltersToSearch("?search=foo&page=3", DEFAULT_GRID_FILTERS)).toBe(
      "",
    );
    // Round-trips through parse.
    expect(parseGridFilters("?search=foo&page=3").search).toBe("foo");
    expect(serializeGridFilter("page", "1")).toBeNull();
  });
});
