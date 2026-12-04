"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { type Sizes, sizesSchema } from "@/lib/api/account";

import { goSignInAgain, sendAccount } from "./send";
import { useSignedIn } from "./use-signed-in";

/** What each kind of size is called on the page (Phase 4, step 4b). */
export const SIZE_KIND_LABELS: Record<string, string> = {
  hats: "Hat size",
  caps: "Cap size",
  boots: "Boot size",
  belts: "Belt size",
  full_sleeve: "Jackets and full sleeve shirts",
  half_sleeve: "Half sleeve shirts and jackets",
  vests: "Vests",
  lowers: "Jeans and trousers",
};

const SIZES_QUERY = ["account", "sizes"] as const;
const EMPTY: Sizes = { mine: {}, choices: {} };

/**
 * The signed in shopper's sizes, read on the shopper's side once per page: product pages are cached and shared by
 * everyone, so a person's sizes are never part of them. Signed out it reads nothing and saves nothing.
 */
export function useMySizes(wanted = true) {
  const signedIn = useSignedIn();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: SIZES_QUERY,
    enabled: signedIn && wanted,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch("/api/account/sizes", { credentials: "same-origin", cache: "no-store" });
      // A failed read is retried, never kept as "no sizes" (signed out answers an empty list, not an error).
      if (!res.ok) throw new Error("Your sizes could not be read just now.");
      const parsed = sizesSchema.safeParse(await res.json());
      return parsed.success ? parsed.data : EMPTY;
    },
  });
  const save = useMutation({
    mutationFn: async ({ kind, size }: { kind: string; size: string }) => {
      const res = await sendAccount("PUT", "/api/account/sizes", { kind, size });
      if (!res.ok && res.code === "SIGNED_OUT") goSignInAgain(window.location.pathname);
      if (!res.ok) throw new Error(res.message);
      return sizesSchema.parse(res.body);
    },
    onSuccess: (next) => client.setQueryData(SIZES_QUERY, next),
  });
  return { signedIn, sizes: (signedIn && query.data) || EMPTY, save };
}

/** After the account page keeps or forgets a size, product pages read the new sizes, never an older copy. */
export function useSizesChanged(): (next: Sizes) => void {
  const client = useQueryClient();
  return (next) => client.setQueryData(SIZES_QUERY, next);
}
