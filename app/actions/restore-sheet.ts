"use server";

import { revalidatePath } from "next/cache";
import { restoreSheet as restoreSheetBE } from "@/be/sheet/restore-sheet";
import type { DeleteSheetInput } from "@/be/sheet/validation-schema";
import { handleGuardedApi } from "@/app/utils/handle-guarded-api";

export async function restoreSheet(input: DeleteSheetInput) {
  const result = await handleGuardedApi(() => restoreSheetBE(input));
  if (result.success) {
    revalidatePath("/");
    revalidatePath("/trash");
    // Restore regenerates a clean slug: evict the deleted-period (mangled)
    // path — it may hold a cached 404 — and generate the restored page under
    // its new slug.
    revalidatePath(`/sheet/${result.data.previousSlug}`);
    revalidatePath(`/sheet/${result.data.slug}`);
  }
  return result;
}
