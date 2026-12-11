import { db } from "@/be/db";
import {
  apiError,
  ApiErrorCode,
  apiSuccess,
  type ApiResponse,
  type ApiResponseData,
} from "@/be/response";

export type SheetItem = {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  meter: string;
  tempo: number;
  scale: string;
  createdAt: Date;
};

async function fetchAllSheets(): Promise<SheetItem[]> {
  const sheets = await db
    .selectFrom("Sheet")
    .select([
      "id",
      "slug",
      "title",
      "author",
      "meter",
      "tempo",
      "scale",
      "createdAt",
    ])
    .where("deletedAt", "is", null)
    .orderBy("createdAt", "desc")
    .execute();

  if (sheets.length === 0) {
    return [];
  }

  return sheets.map((sheet) => ({
    id: sheet.id,
    slug: sheet.slug,
    title: sheet.title,
    author: sheet.author,
    meter: sheet.meter,
    tempo: sheet.tempo,
    scale: sheet.scale,
    createdAt: sheet.createdAt,
  }));
}

export async function getAllSheets(): Promise<ApiResponse<SheetItem[]>> {
  try {
    return apiSuccess(await fetchAllSheets());
  } catch {
    return apiError(ApiErrorCode.INTERNAL_ERROR);
  }
}

export type GetAllSheetsData = ApiResponseData<typeof getAllSheets>;
