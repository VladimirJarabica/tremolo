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
import { sheetBySlugCacheKey } from "./get-sheet-by-slug";

export async function deleteSheet(
  input: DeleteSheetInput,
): Promise<ApiResponse<{ id: string; slug: string }>> {
  const { user } = await requireSheetOwnership(input.sheetId);

  const parsed = deleteSheetSchema.safeParse(input);
  if (!parsed.success) {
    return apiError(ApiErrorCode.INVALID_INPUT, parsed.error);
  }

  try {
    const now = new Date();
    const deletedSlug = `deleted-${now.getTime()}`;

    // The slug is renamed below, so read the old one to evict its public cache.
    const current = await db
      .selectFrom("Sheet")
      .select(["slug"])
      .where("id", "=", parsed.data.sheetId)
      .where("userId", "=", user.id)
      .where("deletedAt", "is", null)
      .executeTakeFirst();

    if (!current) {
      return apiError(ApiErrorCode.NOT_FOUND);
    }

    const sheet = await db
      .updateTable("Sheet")
      .set({ deletedAt: now, updatedAt: now, slug: deletedSlug })
      .where("id", "=", parsed.data.sheetId)
      .where("userId", "=", user.id)
      .where("deletedAt", "is", null)
      .returning(["id"])
      .executeTakeFirst();

    if (!sheet) {
      return apiError(ApiErrorCode.NOT_FOUND);
    }

    await deleteCacheKey([
      allSheetsCacheKey(),
      sheetBySlugCacheKey(current.slug),
    ]);

    // Return the pre-rename slug so the action can revalidate its ISR path
    // (the next render of the old URL must 404).
    return apiSuccess({ id: sheet.id, slug: current.slug });
  } catch {
    return apiError(ApiErrorCode.FAILED_TO_DELETE);
  }
}

export type DeleteSheetData = ApiResponseData<typeof deleteSheet>;
