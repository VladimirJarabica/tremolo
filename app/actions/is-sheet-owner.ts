"use server";

import { handleGuardedApi } from "@/app/utils/handle-guarded-api";
import { isSheetOwner as isSheetOwnerBE } from "@/be/sheet/is-sheet-owner";

export async function isSheetOwner(sheetId: string) {
  return handleGuardedApi(() => isSheetOwnerBE({ sheetId }));
}
