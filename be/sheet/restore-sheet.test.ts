import { beforeEach, describe, expect, it, vi } from "vitest";

import { restoreSheet } from "./restore-sheet";
import { allSheetsCacheKey } from "./get-all-sheets";
import { sheetBySlugCacheKey } from "./get-sheet-by-slug";
import { queue, type MockDbCall } from "./test-mocks";

const mocks = vi.hoisted(() => ({
  dbState: { results: {}, calls: [] as MockDbCall[] },
  requireSheetOwnership: vi.fn(),
  deleteCacheKey: vi.fn(),
  createSheetSlug: vi.fn(),
}));

vi.mock("@/be/db", async () => {
  const { createMockDb } = await import("./test-mocks");
  return { db: createMockDb(mocks.dbState) };
});

vi.mock("@/be/auth/guards", () => ({
  requireSheetOwnership: mocks.requireSheetOwnership,
  getUserContext: vi.fn(),
}));

vi.mock("@/be/db/cache", () => ({
  deleteCacheKey: mocks.deleteCacheKey,
  cached: vi.fn(),
}));

vi.mock("@/be/sheet/create-sheet-slug", () => ({
  createSheetSlug: mocks.createSheetSlug,
}));

const uniqueViolation = (): Error =>
  Object.assign(new Error('duplicate key value violates unique constraint "Sheet_slug_key"'), {
    code: "23505",
  });

// No database: the Kysely client is replaced by a chainable mock (see
// ./test-mocks.ts). These tests pin the slug-regeneration behavior that the
// restore action's path revalidation depends on, including the slug race
// retry.
describe("restoreSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dbState.results = {};
    mocks.dbState.calls = [];
    mocks.requireSheetOwnership.mockResolvedValue({ user: { id: "user-1" } });
    mocks.createSheetSlug.mockResolvedValue("my-tune");
  });

  it("regenerates a clean slug and reports the previous (mangled) one", async () => {
    mocks.dbState.results = {
      "trx:selectFrom:Sheet": { title: "My Tune", slug: "deleted-1700000000000" },
      "trx:updateTable:Sheet": { id: "sheet-1" },
    };

    const result = await restoreSheet({ sheetId: "sheet-1" });

    expect(result).toEqual({
      success: true,
      data: {
        id: "sheet-1",
        slug: "my-tune",
        previousSlug: "deleted-1700000000000",
      },
    });
    expect(mocks.createSheetSlug).toHaveBeenCalledWith(
      "My Tune",
      expect.anything(),
    );

    const setCall = mocks.dbState.calls.find(
      (c) =>
        c.op === "updateTable" && c.table === "Sheet" && c.method === "set",
    );
    expect(setCall?.args[0]).toMatchObject({
      deletedAt: null,
      slug: "my-tune",
      updatedAt: expect.any(Date),
    });

    expect(mocks.deleteCacheKey).toHaveBeenCalledWith([
      allSheetsCacheKey(),
      sheetBySlugCacheKey("my-tune"),
    ]);
  });

  it("retries once with a fresh slug on a slug unique violation", async () => {
    mocks.dbState.results = {
      "trx:selectFrom:Sheet": { title: "My Tune", slug: "deleted-123" },
      // First update attempt races a concurrent create; the retry succeeds.
      "trx:updateTable:Sheet": queue([uniqueViolation(), { id: "sheet-1" }]),
    };
    mocks.createSheetSlug
      .mockResolvedValueOnce("my-tune")
      .mockResolvedValueOnce("my-tune-2");

    const result = await restoreSheet({ sheetId: "sheet-1" });

    expect(result).toEqual({
      success: true,
      data: {
        id: "sheet-1",
        slug: "my-tune-2",
        previousSlug: "deleted-123",
      },
    });
    expect(mocks.createSheetSlug).toHaveBeenCalledTimes(2);

    // The retried update writes the fresh slug.
    const setCalls = mocks.dbState.calls.filter(
      (c) =>
        c.op === "updateTable" && c.table === "Sheet" && c.method === "set",
    );
    expect(setCalls.map((c) => (c.args[0] as { slug: string }).slug)).toEqual([
      "my-tune",
      "my-tune-2",
    ]);

    expect(mocks.deleteCacheKey).toHaveBeenCalledWith([
      allSheetsCacheKey(),
      sheetBySlugCacheKey("my-tune-2"),
    ]);
  });

  it("does not swallow unrelated update errors", async () => {
    mocks.dbState.results = {
      "trx:selectFrom:Sheet": { title: "My Tune", slug: "deleted-123" },
      "trx:updateTable:Sheet": queue([new Error("boom")]),
    };

    const result = await restoreSheet({ sheetId: "sheet-1" });

    expect(result).toEqual({
      success: false,
      error: { code: "INTERNAL_ERROR" },
    });
    expect(mocks.createSheetSlug).toHaveBeenCalledTimes(1);
    expect(mocks.deleteCacheKey).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND when there is no soft-deleted sheet for this owner", async () => {
    mocks.dbState.results = { "trx:selectFrom:Sheet": undefined };

    const result = await restoreSheet({ sheetId: "missing" });

    expect(result).toEqual({
      success: false,
      error: { code: "NOT_FOUND" },
    });
    expect(mocks.createSheetSlug).not.toHaveBeenCalled();
    expect(mocks.deleteCacheKey).not.toHaveBeenCalled();
  });
});
