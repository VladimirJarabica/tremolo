"use server";

import { revalidatePath } from "next/cache";
import { updateSheet as updateSheetBE } from "@/be/sheet/update-sheet";
import type { UpdateSheetInput } from "@/be/sheet/validation-schema";
import { handleGuardedApi } from "@/app/utils/handle-guarded-api";

export async function updateSheet(input: UpdateSheetInput) {
  const result = await handleGuardedApi(() => updateSheetBE(input));
  if (result.success) {
    revalidatePath("/");
    // The slug regenerates on title change — evict both ISR paths so the old
    // URL 404s and the new one renders fresh.
    revalidatePath(`/sheet/${result.data.previousSlug}`);
    if (result.data.slug !== result.data.previousSlug) {
      revalidatePath(`/sheet/${result.data.slug}`);
    }
  }
  return result;
}
