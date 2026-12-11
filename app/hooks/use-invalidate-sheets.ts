"use client";

import { useQueryClient } from "@tanstack/react-query";

/** Query key of the client-side sheet list (SheetGrid's useQuery). */
export const SHEETS_QUERY_KEY = ["sheets"] as const;

/**
 * Invalidate the client-side sheet list after any successful sheet mutation
 * (create/update/delete/restore/hard-delete). The server revalidates the
 * ISR routes; this refreshes the React Query cache, which `initialData` only
 * seeds when empty — without this, a navigation back to `/` can show the old
 * list for up to the 5-minute staleTime.
 */
export function useInvalidateSheets() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: SHEETS_QUERY_KEY });
  };
}
