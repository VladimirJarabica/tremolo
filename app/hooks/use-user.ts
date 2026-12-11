"use client";

import { useQuery } from "@tanstack/react-query";

import { getUser } from "@/app/actions/auth";

/**
 * Current user, fetched client-side via a per-user Server Action (never part
 * of the static/prerendered shell). The action projects the row to
 * `{ id, email }`. `undefined` while loading, `null` when anonymous. Sign-in/
 * out must invalidate the ["me"] key.
 */
export function useUser() {
  const { data: user } = useQuery({
    queryKey: ["me"],
    queryFn: getUser,
    staleTime: 5 * 60 * 1000,
  });

  return { user };
}
