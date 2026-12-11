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
import { createSheetSlug } from "./create-sheet-slug";

// Postgres SQLSTATE for unique-constraint violation.
const UNIQUE_VIOLATION = "23505";

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Error && (error as { code?: unknown }).code === UNIQUE_VIOLATION;

export async function restoreSheet(
  input: DeleteSheetInput,
): Promise<ApiResponse<{ id: string; slug: string; previousSlug: string }>> {
  const { user } = await requireSheetOwnership(input.sheetId);

  const parsed = deleteSheetSchema.safeParse(input);
  if (!parsed.success) {
    return apiError(ApiErrorCode.INVALID_INPUT, parsed.error);
  }

  try {
    // Slug generation and the restore run in one transaction: deleteSheet
    // renames the slug to `deleted-<ts>` so the public URL dies; restoring
    // must not keep that mangled slug, and the regenerated one must not race
    // a concurrent create/rename. The update itself runs in a savepoint so a
    // slug unique violation can be retried inside the transaction.
    const result = await db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom("Sheet")
        .select(["title", "slug"])
        .where("id", "=", parsed.data.sheetId)
        .where("userId", "=", user.id)
        .where("deletedAt", "is not", null)
        .executeTakeFirst();

      if (current === undefined) {
        return apiError(ApiErrorCode.NOT_FOUND);
      }

      const updateRestored = (slug: string) =>
        trx.transaction().execute(async (sp) =>
          sp
            .updateTable("Sheet")
            .set({
              deletedAt: null,
              updatedAt: new Date(),
              slug,
            })
            .where("id", "=", parsed.data.sheetId)
            .where("userId", "=", user.id)
            .where("deletedAt", "is not", null)
            .returning(["id"])
            .executeTakeFirst(),
        );

      let newSlug = await createSheetSlug(current.title, trx);
      let sheet: { id: string } | undefined;
      try {
        sheet = await updateRestored(newSlug);
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
        // A concurrent create/rename committed the same slug between
        // generation and this update. createSheetSlug now sees the
        // competitor — retry once with a fresh slug.
        newSlug = await createSheetSlug(current.title, trx);
        sheet = await updateRestored(newSlug);
      }

      if (sheet === undefined) {
        return apiError(ApiErrorCode.NOT_FOUND);
      }

      // `previousSlug` lets the action revalidate the deleted-period path,
      // which may hold a cached 404.
      return apiSuccess({
        id: sheet.id,
        slug: newSlug,
        previousSlug: current.slug,
      });
    });

    if (!result.success) {
      return result;
    }

    // Evict caches only after the transaction has committed.
    await deleteCacheKey([
      allSheetsCacheKey(),
      sheetBySlugCacheKey(result.data.slug),
    ]);

    return result;
  } catch {
    return apiError(ApiErrorCode.INTERNAL_ERROR);
  }
}

export type RestoreSheetData = ApiResponseData<typeof restoreSheet>;
