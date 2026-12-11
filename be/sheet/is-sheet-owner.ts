import { getUserContext } from "@/be/auth/guards";
import { db } from "@/be/db";
import {
  apiError,
  ApiErrorCode,
  apiSuccess,
  type ApiResponse,
} from "@/be/response";
import { isSheetOwnerSchema, type IsSheetOwnerInput } from "./validation-schema";

/**
 * Ownership check for the logged-in user. Public sheet reads no longer ship
 * the owner's `userId` (static HTML must not carry user identifiers), so
 * clients call this guarded action to decide whether to render owner-only UI
 * (editor, add-to-list). Anonymous callers get UNAUTHENTICATED, which the
 * client treats as "not owner".
 */
export async function isSheetOwner(
  input: IsSheetOwnerInput,
): Promise<ApiResponse<{ isOwner: boolean }>> {
  const parsed = isSheetOwnerSchema.safeParse(input);
  if (!parsed.success) {
    return apiError(ApiErrorCode.INVALID_INPUT, parsed.error);
  }

  const { user } = await getUserContext();

  const sheet = await db
    .selectFrom("Sheet")
    .select(["id"])
    .where("id", "=", parsed.data.sheetId)
    .where("userId", "=", user.id)
    .where("deletedAt", "is", null)
    .executeTakeFirst();

  return apiSuccess({ isOwner: sheet !== undefined });
}
