import { db } from "@/be/db";
import { requireSheetOwnership } from "@/be/auth/guards";
import { deleteSheetSchema, type DeleteSheetInput } from "./validation-schema";
import {
  apiError,
  ApiErrorCode,
  apiSuccess,
  type ApiResponse,
  type ApiResponseData,
} from "@/be/response";
import { deleteCacheKey } from "@/be/db/cache";
import { allSheetsCacheKey } from "./get-all-sheets";

export async function hardDeleteSheet(
  input: DeleteSheetInput,
): Promise<ApiResponse<{ id: string; slug: string }>> {
  const { user } = await requireSheetOwnership(input.sheetId);

  const parsed = deleteSheetSchema.safeParse(input);
  if (!parsed.success) {
    return apiError(ApiErrorCode.INVALID_INPUT, parsed.error);
  }

  try {
    // Read the (mangled) slug before deleting so the action can revalidate
    // the sheet's ISR path — it may hold a cached 404 or page render. Only
    // trashed sheets are eligible: a direct call must not hard-delete a live
    // sheet (that path is soft-delete → trash).
    const current = await db
      .selectFrom("Sheet")
      .select(["slug"])
      .where("id", "=", parsed.data.sheetId)
      .where("userId", "=", user.id)
      .where("deletedAt", "is not", null)
      .executeTakeFirst();

    if (current === undefined) {
      return apiError(ApiErrorCode.NOT_FOUND);
    }

    const sheet = await db.transaction().execute(async (trx) => {
      // ListItem.sheetId is ON DELETE RESTRICT and a (public) sheet can be a
      // member of any user's list — deleting the Sheet without removing its
      // ListItem rows fails the FK and the error would surface only as a
      // swallowed FAILED_TO_DELETE. Clean up membership first, inside the
      // same transaction:
      // 1. Lists whose sheetIdsOrder mentions the sheet (prune the id).
      const affectedLists = await trx
        .selectFrom("List")
        .innerJoin("ListItem", "ListItem.listId", "List.id")
        .select(["List.id", "List.sheetIdsOrder"])
        .where("ListItem.sheetId", "=", parsed.data.sheetId)
        .execute();

      // 2. The membership rows themselves.
      await trx
        .deleteFrom("ListItem")
        .where("sheetId", "=", parsed.data.sheetId)
        .execute();

      for (const list of affectedLists) {
        await trx
          .updateTable("List")
          .set({
            sheetIdsOrder: list.sheetIdsOrder.filter(
              (sheetId) => sheetId !== parsed.data.sheetId,
            ),
            updatedAt: new Date(),
          })
          .where("id", "=", list.id)
          .execute();
      }

      // 3. The sheet (trashed only — belt and braces with the select above).
      //    The userId filter guarantees we never touch a sheet the caller
      //    does not own.
      return trx
        .deleteFrom("Sheet")
        .where("id", "=", parsed.data.sheetId)
        .where("userId", "=", user.id)
        .where("deletedAt", "is not", null)
        .returning(["id"])
        .executeTakeFirst();
    });

    if (!sheet) {
      return apiError(ApiErrorCode.NOT_FOUND);
    }

    await deleteCacheKey(allSheetsCacheKey());

    return apiSuccess({ id: sheet.id, slug: current.slug });
  } catch {
    return apiError(ApiErrorCode.FAILED_TO_DELETE);
  }
}

export type HardDeleteSheetData = ApiResponseData<typeof hardDeleteSheet>;
