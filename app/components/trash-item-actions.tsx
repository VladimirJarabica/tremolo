"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { hardDeleteSheet } from "@/app/actions/hard-delete-sheet";
import { restoreSheet } from "@/app/actions/restore-sheet";
import { useInvalidateLists } from "@/app/hooks/use-lists";
import { useInvalidateSheets } from "@/app/hooks/use-invalidate-sheets";

/**
 * Restore / hard-delete buttons for the trash page. Hard-delete removes the
 * sheet's ListItem rows from lists (and restore brings them back), so the
 * client-side ["lists"] cache is invalidated after a successful mutation —
 * list data has no server-side cache (private, dynamic pages).
 */
export function TrashItemActions({ sheetId }: { sheetId: string }): React.JSX.Element {
  const router = useRouter();
  const invalidateLists = useInvalidateLists();
  const invalidateSheets = useInvalidateSheets();
  const [isPending, setIsPending] = useState<"restore" | "delete" | null>(
    null,
  );

  async function handleRestore(): Promise<void> {
    setIsPending("restore");
    try {
      const result = await restoreSheet({ sheetId });
      if (result.success) {
        // Restore re-adds the sheet to the public listing (and to its lists).
        invalidateSheets();
        invalidateLists();
        router.refresh();
      }
    } finally {
      setIsPending(null);
    }
  }

  async function handleHardDelete(): Promise<void> {
    if (
      !confirm(
        "Delete this sheet permanently? This also removes it from all lists that contain it.",
      )
    ) {
      return;
    }
    setIsPending("delete");
    try {
      const result = await hardDeleteSheet({ sheetId });
      if (result.success) {
        invalidateSheets();
        invalidateLists();
        router.refresh();
      }
    } finally {
      setIsPending(null);
    }
  }

  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={handleRestore}
        disabled={isPending !== null}
        className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
      >
        {isPending === "restore" ? "Restoring..." : "Restore"}
      </button>
      <button
        type="button"
        onClick={handleHardDelete}
        disabled={isPending !== null}
        className="rounded-lg border border-destructive px-3 py-1.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
      >
        {isPending === "delete" ? "Deleting..." : "Delete Forever"}
      </button>
    </div>
  );
}
