"use client";

import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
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
/** A product's web address, as the store makes them; anything else from ?save= is ignored. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isSlug = (s: string) => s.length <= 200 && SLUG.test(s);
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
      const res = await sendAccount(on ? "PUT" : "DELETE", `/api/account/saved/${encodeURIComponent(slug)}`, {});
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
    // Only the heart that failed turns back; taps on other pieces since then keep their state.
    onError: (_e, { slug, on }, ctx) =>
      client.setQueryData<SavedPiece[]>(SAVED_QUERY, (list = []) => {
        if (on) return list.filter((p) => p.slug !== slug);
        const was = ctx?.before?.find((p) => p.slug === slug);
        return was && !list.some((p) => p.slug === slug) ? [was, ...list] : list;
      }),
    onSuccess: (_d, { slug, on }) => {
      if (on) track("saved_piece", { slug });
    },
    // The list is read again once the taps settle, so it holds the full cards and the last state.
    onSettled: () => {
      if (client.isMutating({ mutationKey: MOVE }) <= 1) void client.invalidateQueries({ queryKey: SAVED_QUERY });
    },
  });

  // Every heart has its own save, so why the last one was refused is read across all of them.
  const refused = useMutationState({ filters: { mutationKey: MOVE, status: "error" }, select: (m) => (m.state.error as Error | null)?.message ?? "" });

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
    if (slug === null) return;
    done.current = true;
    url.searchParams.delete(SAVE_PARAM);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    if (isSlug(slug)) saveOnReturn.current({ slug, on: true });
  }, [signedIn]);

  return {
    signedIn,
    isSaved: (slug: string) => pieces.some((p) => p.slug === slug),
    /** Waits for the list: a tap before it arrives could save a piece that is already saved instead of letting it go. */
    ready: !signedIn || !query.isPending,
    toggle: (slug: string) => {
      if (signedIn && query.isPending) return;
      move.mutate({ slug, on: !pieces.some((p) => p.slug === slug) });
    },
    /** Where a signed out heart goes: sign in, then back to this very page (its filters too) saving the piece. */
    signInToSave: (slug: string, search = "") => {
      const q = new URLSearchParams(search);
      q.set(SAVE_PARAM, slug);
      return signInHref(`${pathname || "/"}?${q.toString()}`);
    },
    pieces,
    /** The list is on its way (signed in, not read yet). */
    loading: signedIn && query.isPending,
    /** The list could not be read. */
    failed: signedIn && query.isError,
    error: refused.at(-1) ?? "",
  };
}
