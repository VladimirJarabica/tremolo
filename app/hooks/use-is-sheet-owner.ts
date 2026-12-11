"use client";

import { useQuery } from "@tanstack/react-query";

import { isSheetOwner } from "@/app/actions/is-sheet-owner";

/**
 * Ownership of a sheet for the current user, checked client-side via a
 * guarded Server Action. Public sheet payloads no longer ship the owner's
 * `userId`, so this is the only way to decide whether owner-only UI
 * (editor, add-to-list) should render. Anonymous callers resolve to false.
 */
export function useIsSheetOwner(sheetId: string): boolean {
  const { data } = useQuery({
    queryKey: ["sheet-owner", sheetId],
    queryFn: () => isSheetOwner(sheetId),
    enabled: sheetId !== "",
    staleTime: 5 * 60 * 1000,
  });

  return data?.success === true && data.data.isOwner;
}
