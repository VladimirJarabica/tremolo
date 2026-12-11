import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthError, AuthErrorCode } from "@/be/auth/auth-error";
import { isSheetOwner } from "./is-sheet-owner";
import type { MockDbCall } from "./test-mocks";

const mocks = vi.hoisted(() => ({
  dbState: { results: {}, calls: [] as MockDbCall[] },
  getUserContext: vi.fn(),
}));

vi.mock("@/be/db", async () => {
  const { createMockDb } = await import("./test-mocks");
  return { db: createMockDb(mocks.dbState) };
});

vi.mock("@/be/auth/guards", () => ({
  getUserContext: mocks.getUserContext,
  requireSheetOwnership: vi.fn(),
}));

// No database: the Kysely client is replaced by a chainable mock (see
// ./test-mocks.ts). These tests pin the ownership semantics that the
// client-side editor gating relies on.
describe("isSheetOwner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dbState.results = {};
    mocks.dbState.calls = [];
  });

  it("rejects for anonymous users (the action layer maps this to UNAUTHENTICATED)", async () => {
    mocks.getUserContext.mockRejectedValue(
      new AuthError(AuthErrorCode.AUTH_NOT_AUTHENTICATED),
    );

    await expect(isSheetOwner({ sheetId: "sheet-1" })).rejects.toBeInstanceOf(
      AuthError,
    );
    expect(mocks.dbState.calls).toHaveLength(0);
  });

  it("returns false when the sheet belongs to another user", async () => {
    mocks.getUserContext.mockResolvedValue({
      user: { id: "user-1" },
    });
    mocks.dbState.results = { "db:selectFrom:Sheet": undefined };

    const result = await isSheetOwner({ sheetId: "sheet-1" });

    expect(result).toEqual({ success: true, data: { isOwner: false } });
  });

  it("returns true for the owner", async () => {
    mocks.getUserContext.mockResolvedValue({
      user: { id: "user-1" },
    });
    mocks.dbState.results = {
      "db:selectFrom:Sheet": { id: "sheet-1" },
    };

    const result = await isSheetOwner({ sheetId: "sheet-1" });

    expect(result).toEqual({ success: true, data: { isOwner: true } });
  });

  it("scopes the query to the caller and excludes soft-deleted sheets", async () => {
    mocks.getUserContext.mockResolvedValue({
      user: { id: "user-1" },
    });
    mocks.dbState.results = { "db:selectFrom:Sheet": undefined };

    await isSheetOwner({ sheetId: "sheet-1" });

    const whereArgs = mocks.dbState.calls
      .filter(
        (c) =>
          c.scope === "db" &&
          c.op === "selectFrom" &&
          c.table === "Sheet" &&
          c.method === "where",
      )
      .map((c) => c.args);

    expect(whereArgs).toContainEqual(["id", "=", "sheet-1"]);
    expect(whereArgs).toContainEqual(["userId", "=", "user-1"]);
    expect(whereArgs).toContainEqual(["deletedAt", "is", null]);
  });
});
