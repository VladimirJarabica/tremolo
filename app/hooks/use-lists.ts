"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { getLists } from "@/app/actions/get-lists";
import type { GetListsData } from "@/be/list/get-lists";

export const LISTS_QUERY_KEY = ["lists"] as const;

/**
 * Per-user lists, fetched client-side via a per-user Server Action (never
 * part of the static/prerendered shell). `undefined` while loading, `[]` when
 * the user has no lists or is anonymous. List mutations must invalidate via
 * `useInvalidateLists()`.
 */
export function useLists() {
  const { data: lists } = useQuery({
    queryKey: LISTS_QUERY_KEY,
    queryFn: async (): Promise<GetListsData> => {
      const result = await getLists();
      return result.success ? result.data : [];
    },
    staleTime: 5 * 60 * 1000,
  });

  return { lists };
}

/**
 * Invalidate the per-user lists after any list mutation (create/rename/delete
 * list, add/remove/reorder items, transpose) so the sidebar and list-dependent
 * views refetch.
 */
export function useInvalidateLists() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: LISTS_QUERY_KEY });
  };
}
