"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { track } from "@/lib/analytics/track";
import { type SavedPiece, savedSchema } from "@/lib/api/account";

import { signInHref } from "./account-button";
import { goSignInAgain, sendAccount } from "./send";
import { useSignedIn } from "./use-signed-in";

const SAVED_QUERY = ["account", "saved"] as const;
const MOVE = ["account", "saved", "move"] as const;
const SAVE_PARAM = "save";
const NONE: SavedPiece[] = [];

/**
 * Saved pieces (Phase 4, step 4c): the hearts. Read on the shopper's side once per page, as product pages and lists
 * are cached and shared by everyone. A heart turns at once and turns back if the save fails; quick taps end in the
 * last state. Signed out, the heart goes to sign in and comes back with ?save=, which saves the piece on return.
 */
export function useSaved() {
  const signedIn = useSignedIn();
  const client = useQueryClient();
  const pathname = usePathname();
  const query = useQuery({
    queryKey: SAVED_QUERY,
    enabled: signedIn,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch("/api/account/saved", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error("Your saved pieces could not be read just now.");
      return savedSchema.parse(await res.json()).pieces;
    },
  });
  const pieces = (signedIn && query.data) || NONE;

  const move = useMutation({
    mutationKey: MOVE,
    mutationFn: async ({ slug, on }: { slug: string; on: boolean }) => {
      const res = await sendAccount(on ? "PUT" : "DELETE", `/api/account/saved/${slug}`, {});
      if (!res.ok && res.code === "SIGNED_OUT") goSignInAgain(window.location.pathname);
      if (!res.ok) throw new Error(res.message);
    },
    onMutate: async ({ slug, on }) => {
      await client.cancelQueries({ queryKey: SAVED_QUERY });
      const before = client.getQueryData<SavedPiece[]>(SAVED_QUERY);
      client.setQueryData<SavedPiece[]>(SAVED_QUERY, (list = []) =>
        on ? (list.some((p) => p.slug === slug) ? list : [{ slug } as SavedPiece, ...list]) : list.filter((p) => p.slug !== slug),
      );
      return { before };
    },
    onError: (_e, _v, ctx) => client.setQueryData(SAVED_QUERY, ctx?.before),
    onSuccess: (_d, { slug, on }) => {
      if (on) track("saved_piece", { slug });
    },
    // The list is read again once the taps settle, so it holds the full cards and the last state.
    onSettled: () => {
      if (client.isMutating({ mutationKey: MOVE }) <= 1) void client.invalidateQueries({ queryKey: SAVED_QUERY });
    },
  });

  // Back from sign in with ?save=: save that piece once, then take the word out of the address.
  const saveOnReturn = useRef(move.mutate);
  useEffect(() => {
    saveOnReturn.current = move.mutate;
  });
  const done = useRef(false);
  useEffect(() => {
    if (!signedIn || done.current) return;
    const url = new URL(window.location.href);
    const slug = url.searchParams.get(SAVE_PARAM);
    if (!slug) return;
    done.current = true;
    url.searchParams.delete(SAVE_PARAM);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    saveOnReturn.current({ slug, on: true });
  }, [signedIn]);

  return {
    signedIn,
    isSaved: (slug: string) => pieces.some((p) => p.slug === slug),
    toggle: (slug: string) => move.mutate({ slug, on: !pieces.some((p) => p.slug === slug) }),
    /** Where a signed out heart goes: sign in, then back here saving the piece. */
    signInToSave: (slug: string) => signInHref(`${pathname || "/"}?${SAVE_PARAM}=${encodeURIComponent(slug)}`),
    pieces,
    /** The list is on its way (signed in, not read yet). */
    loading: signedIn && query.isPending,
    /** The list could not be read. */
    failed: signedIn && query.isError,
    error: move.error?.message ?? "",
  };
}
