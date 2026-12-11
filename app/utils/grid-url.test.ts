import { describe, expect, it } from "vitest";

import {
  DEFAULT_GRID_FILTERS,
  gridFiltersToSearch,
  parseGridFilters,
  searchEquals,
  serializeGridFilter,
  type GridFilters,
} from "./grid-url";

describe("parseGridFilters", () => {
  it("returns defaults for an empty query", () => {
    expect(parseGridFilters("")).toEqual(DEFAULT_GRID_FILTERS);
  });

  it("reads known params", () => {
    expect(
      parseGridFilters("?search=foo&meter=m_3_4&tempoRange=fast&scale=Am&orderBy=title&page=4"),
    ).toEqual<GridFilters>({
      search: "foo",
      meter: "m_3_4",
      tempoRange: "fast",
      scale: "Am",
      orderBy: "title",
      page: "4",
    });
  });

  it("falls back to defaults for unknown/invalid values", () => {
    const parsed = parseGridFilters("?orderBy=bogus&foo=bar&search=");
    expect(parsed.orderBy).toBe("createdAt");
    expect(parsed.search).toBe("");
  });

  it("decodes URL-encoded values", () => {
    const parsed = parseGridFilters("?search=caf%C3%A9%20tune&scale=Bb");
    expect(parsed.search).toBe("café tune");
    expect(parsed.scale).toBe("Bb");
  });

  it("validates tempoRange — unknown values fall back to the default", () => {
    expect(parseGridFilters("?tempoRange=foo").tempoRange).toBe("");
    expect(parseGridFilters("?tempoRange=SLOW").tempoRange).toBe("");
    for (const valid of ["slow", "medium", "fast"]) {
      expect(parseGridFilters(`?tempoRange=${valid}`).tempoRange).toBe(valid);
    }
  });

  it("validates meter against the known enum", () => {
    expect(parseGridFilters("?meter=m_4_4").meter).toBe("m_4_4");
    expect(parseGridFilters("?meter=m_9_8").meter).toBe("");
    expect(parseGridFilters("?meter=4/4").meter).toBe("");
  });

  it("validates scale against the known enum", () => {
    expect(parseGridFilters("?scale=Am").scale).toBe("Am");
    expect(parseGridFilters("?scale=Qq").scale).toBe("");
    expect(parseGridFilters("?scale=a%2Fm").scale).toBe("");
  });

  it("keeps the raw page value (sanitized at use by the clamp)", () => {
    expect(parseGridFilters("?page=3").page).toBe("3");
    expect(parseGridFilters("?page=999").page).toBe("999");
    expect(parseGridFilters("?page=-3").page).toBe("-3");
  });
});

describe("serializeGridFilter", () => {
  it("omits defaults from the URL", () => {
    for (const key of Object.keys(DEFAULT_GRID_FILTERS) as Array<
      keyof GridFilters
    >) {
      expect(serializeGridFilter(key, DEFAULT_GRID_FILTERS[key])).toBeNull();
    }
  });

  it("keeps non-default values", () => {
    expect(serializeGridFilter("search", "foo")).toBe("foo");
    expect(serializeGridFilter("orderBy", "title")).toBe("title");
    expect(serializeGridFilter("page", "3")).toBe("3");
  });
});

describe("gridFiltersToSearch", () => {
  it("writes only non-default filters, in a stable order", () => {
    const search = gridFiltersToSearch("", {
      ...DEFAULT_GRID_FILTERS,
      search: "foo",
      page: "3",
    });
    expect(search).toBe("search=foo&page=3");
  });

  it("preserves unrelated params", () => {
    expect(
      gridFiltersToSearch("?utm_source=newsletter&search=foo", DEFAULT_GRID_FILTERS),
    ).toBe("utm_source=newsletter");
  });

  it("drops params that return to their default", () => {
    const search = gridFiltersToSearch("", {
      ...DEFAULT_GRID_FILTERS,
      search: "foo",
      page: "3",
    });
    expect(gridFiltersToSearch(search, DEFAULT_GRID_FILTERS)).toBe("");
  });

  it("URL-encodes special characters and round-trips them", () => {
    const filters: GridFilters = {
      ...DEFAULT_GRID_FILTERS,
      search: "café & = tune",
    };
    const search = gridFiltersToSearch("", filters);
    // URLSearchParams uses application/x-www-form-urlencoded (+ for spaces);
    // parsing accepts both + and %20.
    expect(search).toBe("search=caf%C3%A9+%26+%3D+tune");
    expect(parseGridFilters(`?${search}`).search).toBe("café & = tune");
    expect(
      parseGridFilters("?search=caf%C3%A9%20%26%20%3D%20tune").search,
    ).toBe("café & = tune");
  });
});

describe("searchEquals", () => {
  it("compares equal query strings", () => {
    expect(searchEquals("search=foo&page=3", "search=foo&page=3")).toBe(true);
  });

  it("ignores param order", () => {
    expect(searchEquals("a=1&search=foo", "search=foo&a=1")).toBe(true);
  });

  it("detects different params or values", () => {
    expect(searchEquals("search=foo", "search=bar")).toBe(false);
    expect(searchEquals("search=foo", "search=foo&page=2")).toBe(false);
    expect(searchEquals("", "search=foo")).toBe(false);
  });
});
