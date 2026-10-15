import { db } from "@/be/db";
import { TIMES_IN_SECONDS } from "@/lib/constants";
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
import { cached } from "../db/cache";

// Sheets are public by link (read-only; mutations stay owner-guarded), so the
// cache is shared by everyone who opens the slug.
export const sheetBySlugCacheKey = (slug: string) => `getSheetBySlug:${slug}`;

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
    userId: string;
    createdAt: Date;
    updatedAt: Date;
  }>
> {
  const parsed = getSheetBySlugSchema.safeParse(input);
  if (!parsed.success) {
    return apiError(ApiErrorCode.INVALID_INPUT, parsed.error);
  }

  return await cached(async () => {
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
          "userId",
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
  }, sheetBySlugCacheKey(parsed.data.slug), TIMES_IN_SECONDS.HOUR, (result) => result.success);
}

export type SheetBySlug = ApiResponseData<typeof getSheetBySlug>;
