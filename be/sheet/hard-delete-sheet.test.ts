import { beforeEach, describe, expect, it, vi } from "vitest";

import { hardDeleteSheet } from "./hard-delete-sheet";
import { allSheetsCacheKey } from "./get-all-sheets";
import type { MockDbCall } from "./test-mocks";

const mocks = vi.hoisted(() => ({
  dbState: { results: {}, calls: [] as MockDbCall[] },
  requireSheetOwnership: vi.fn(),
  deleteCacheKey: vi.fn(),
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

// No database: the Kysely client is replaced by a chainable mock (see
// ./test-mocks.ts). These tests verify orchestration — membership cleanup
// order, the pruned sheetIdsOrder, cache eviction, error paths — not SQL.
describe("hardDeleteSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dbState.results = {};
    mocks.dbState.calls = [];
    mocks.requireSheetOwnership.mockResolvedValue({ user: { id: "user-1" } });
  });

  it("removes list membership before deleting the sheet and evicts caches", async () => {
    mocks.dbState.results = {
      "db:selectFrom:Sheet": { slug: "deleted-1700000000000" },
      "trx:selectFrom:List": [
        { id: "list-1", sheetIdsOrder: ["sheet-1", "sheet-2"] },
        { id: "list-2", sheetIdsOrder: ["sheet-1"] },
      ],
      "trx:deleteFrom:ListItem": [],
      "trx:updateTable:List": [],
      "trx:deleteFrom:Sheet": { id: "sheet-1" },
    };

    const result = await hardDeleteSheet({ sheetId: "sheet-1" });

    expect(result).toEqual({
      success: true,
      data: { id: "sheet-1", slug: "deleted-1700000000000" },
    });

    const index = (predicate: (call: MockDbCall) => boolean): number =>
      mocks.dbState.calls.findIndex(predicate);

    // ListItem.sheetId is ON DELETE RESTRICT: the membership rows must be
    // deleted (and the denormalized order pruned) before the Sheet itself.
    const listItemDelete = index(
      (c) =>
        c.scope === "trx" &&
        c.op === "deleteFrom" &&
        c.table === "ListItem" &&
        c.method === "execute",
    );
    const orderPrune = index(
      (c) =>
        c.scope === "trx" &&
        c.op === "updateTable" &&
        c.table === "List" &&
        c.method === "execute",
    );
    const sheetDelete = index(
      (c) =>
        c.scope === "trx" &&
        c.op === "deleteFrom" &&
        c.table === "Sheet" &&
        c.method === "executeTakeFirst",
    );

    expect(listItemDelete).toBeGreaterThanOrEqual(0);
    expect(orderPrune).toBeGreaterThan(listItemDelete);
    expect(sheetDelete).toBeGreaterThan(orderPrune);

    // Both affected lists are pruned of the deleted sheet id.
    const setCalls = mocks.dbState.calls.filter(
      (c) =>
        c.op === "updateTable" &&
        c.table === "List" &&
        c.method === "set" &&
        c.scope === "trx",
    );
    expect(setCalls).toHaveLength(2);
    expect(setCalls[0]?.args[0]).toMatchObject({
      sheetIdsOrder: ["sheet-2"],
      updatedAt: expect.any(Date),
    });
    expect(setCalls[1]?.args[0]).toMatchObject({
      sheetIdsOrder: [],
      updatedAt: expect.any(Date),
    });

    // Both the pre-delete lookup and the delete itself are scoped to
    // trashed sheets — a direct call cannot hard-delete a live sheet.
    const sheetWheres = mocks.dbState.calls
      .filter(
        (c) => c.op === "selectFrom" && c.table === "Sheet" && c.method === "where",
      )
      .map((c) => c.args);
    expect(sheetWheres).toContainEqual(["deletedAt", "is not", null]);

    const deleteWheres = mocks.dbState.calls
      .filter(
        (c) =>
          c.scope === "trx" &&
          c.op === "deleteFrom" &&
          c.table === "Sheet" &&
          c.method === "where",
      )
      .map((c) => c.args);
    expect(deleteWheres).toContainEqual(["deletedAt", "is not", null]);

    expect(mocks.deleteCacheKey).toHaveBeenCalledWith(allSheetsCacheKey());
  });

  it("refuses to hard-delete a live (non-trashed) sheet", async () => {
    // The soft-delete filter matches nothing — e.g. the sheet is live.
    mocks.dbState.results = { "db:selectFrom:Sheet": undefined };

    const result = await hardDeleteSheet({ sheetId: "sheet-1" });

    expect(result).toEqual({
      success: false,
      error: { code: "NOT_FOUND" },
    });
    // No transaction ran: no membership cleanup, no delete, no eviction.
    expect(
      mocks.dbState.calls.filter((c) => c.scope === "trx"),
    ).toHaveLength(0);
    expect(mocks.deleteCacheKey).not.toHaveBeenCalled();
  });

  it("deletes ListItem rows scoped to the sheet, all lists", async () => {
    mocks.dbState.results = {
      "db:selectFrom:Sheet": { slug: "deleted-1" },
      "trx:selectFrom:List": [],
      "trx:deleteFrom:ListItem": [],
      "trx:deleteFrom:Sheet": { id: "sheet-1" },
    };

    await hardDeleteSheet({ sheetId: "sheet-1" });

    const whereCalls = mocks.dbState.calls.filter(
      (c) =>
        c.scope === "trx" &&
        c.op === "deleteFrom" &&
        c.table === "ListItem" &&
        c.method === "where",
    );
    expect(whereCalls).toEqual([
      expect.objectContaining({ args: ["sheetId", "=", "sheet-1"] }),
    ]);
  });

  it("returns NOT_FOUND and evicts nothing when the sheet does not exist", async () => {
    mocks.dbState.results = { "db:selectFrom:Sheet": undefined };

    const result = await hardDeleteSheet({ sheetId: "missing" });

    expect(result).toEqual({
      success: false,
      error: { code: "NOT_FOUND" },
    });
    // Only the pre-delete slug lookup ran (select + 3 wheres + takeFirst).
    expect(mocks.dbState.calls).toHaveLength(5);
    expect(mocks.deleteCacheKey).not.toHaveBeenCalled();
  });

  it("rejects invalid input without touching the database", async () => {
    const result = await hardDeleteSheet({ sheetId: "" });

    expect(result).toMatchObject({
      success: false,
      error: { code: "INVALID_INPUT" },
    });
    expect(mocks.dbState.calls).toHaveLength(0);
  });
});
