import { db } from "@/be/db";
import {
  getSheetBySlugSchema,
  type GetSheetBySlugInput,
} from "./validation-schema";
import {
  apiError,
  ApiErrorCode,
  apiSuccess,
  type ApiResponse,
  type ApiResponseData,
} from "@/be/response";

// Sheets are public by design (read-only; mutations stay owner-guarded), so
// the page render is shared by every visitor and ISR-cached.
export async function getSheetBySlug(input: GetSheetBySlugInput): Promise<
  ApiResponse<{
    id: string;
    slug: string;
    title: string;
    author: string | null;
    source: string | null;
    content: string;
    meter: string;
    tempo: number;
    scale: string;
    createdAt: Date;
    updatedAt: Date;
  }>
> {
  const parsed = getSheetBySlugSchema.safeParse(input);
  if (!parsed.success) {
    return apiError(ApiErrorCode.INVALID_INPUT, parsed.error);
  }

  try {
    const sheet = await db
      .selectFrom("Sheet")
      .select([
        "id",
        "slug",
        "title",
        "author",
        "source",
        "content",
        "meter",
        "tempo",
        "scale",
        "createdAt",
        "updatedAt",
      ])
      .where("slug", "=", parsed.data.slug)
      .where("deletedAt", "is", null)
      .executeTakeFirst();

    if (!sheet) {
      return apiError(ApiErrorCode.NOT_FOUND);
    }

    return apiSuccess(sheet);
  } catch {
    return apiError(ApiErrorCode.INTERNAL_ERROR);
  }
}

export type SheetBySlug = ApiResponseData<typeof getSheetBySlug>;
/** The sheet shape consumed by the notation viewers (no slug — list items carry it separately). */
export type SheetDetail = Omit<SheetBySlug, "slug">;
