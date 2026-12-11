"use server";

import { revalidatePath } from "next/cache";
import { deleteSheet as deleteSheetBE } from "@/be/sheet/delete-sheet";
import type { DeleteSheetInput } from "@/be/sheet/validation-schema";
import { handleGuardedApi } from "@/app/utils/handle-guarded-api";

export async function deleteSheet(input: DeleteSheetInput) {
  const result = await handleGuardedApi(() => deleteSheetBE(input));
  if (result.success) {
    revalidatePath("/");
    // Soft-delete renames the slug — evict the old path so it 404s instead of
    // serving the cached page for the revalidate window.
    revalidatePath(`/sheet/${result.data.slug}`);
  }
  return result;
}
