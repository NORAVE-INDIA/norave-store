"use client";

import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

import { settle } from "@/lib/analytics/track";
import { BAG_MARK, type Bag, type BagLine, bagSchema, EMPTY_BAG, isOut, withoutLine, withQuantity } from "@/lib/api/bag";
import { useGlow } from "@/lib/season-look";
import { flyToBag } from "@/v2/season/fly-to-bag";

import { CODE_PRICES } from "./use-code-prices";

const BAG_QUERY = ["bag"] as const;
const BAG_CHANGE = ["bag-change"] as const;

type BagUi = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The last thing that went wrong, in plain words, shown in the drawer until the next change works. */
  problem: string;
  setProblem: (problem: string) => void;
  /** What had focus when the bag opened (Add to bag, the bag button), so closing it goes back there (14e). */
  returnFocusRef: React.RefObject<HTMLElement | null>;
  /** Keeps what has focus now as where the bag's close returns to. */
  rememberFocus: () => void;
};

/** Which piece a line of the bag is, as a product page knows it. */
export type BagPiece = Pick<BagLine, "slug" | "size" | "colour">;

type Adding = {
  variant: string;
  quantity: number;
  /** The button tapped, where the season's light starts. */
  from?: Element | null;
  /** Buy now: the piece is on its way to checkout, so the bag stays closed and a piece already in it is not added again. */
  buy?: BagPiece;
};

const BagUiContext = createContext<BagUi | null>(null);

/**
 * The bag for every page: one query client, and whether the drawer is open. The bag itself is read from the
 * store's own /api/bag, only once this browser has one (the readable mark beside the private key cookie).
 */
export function BagProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }));
  const [open, setOpenState] = useState(false);
  const [problem, setProblem] = useState("");
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const rememberFocus = useCallback(() => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body) returnFocusRef.current = el;
  }, []);
  const setOpen = useCallback(
    (next: boolean) => {
      if (next) rememberFocus();
      setOpenState(next);
    },
    [rememberFocus],
  );
  const ui = useMemo(() => ({ open, setOpen, problem, setProblem, returnFocusRef, rememberFocus }), [open, setOpen, problem, rememberFocus]);
  return (
    <QueryClientProvider client={client}>
      <BagUiContext.Provider value={ui}>{children}</BagUiContext.Provider>
    </QueryClientProvider>
  );
}

export function useBagUi(): BagUi {
  const ui = useContext(BagUiContext);
  if (!ui) throw new Error("useBagUi must be used inside BagProvider");
  return ui;
}

/** Whether this browser may hold a bag, from the readable mark beside the private bag cookie. */
export function hasBag(): boolean {
  return typeof document !== "undefined" && document.cookie.split(";").some((c) => c.trim() === `${BAG_MARK}=1`);
}

const TRY_AGAIN = "Your bag could not be reached just now. Please try again.";

/** The store's answer to a bag request, or the plain words of its refusal as the error. */
async function send(method: string, path: string, body?: unknown): Promise<Bag> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new Error("Your bag could not be reached. Check your connection and try again.");
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (json as { error?: { message?: unknown } } | null)?.error?.message;
    throw new Error(typeof message === "string" ? message : TRY_AGAIN);
  }
  const parsed = bagSchema.safeParse(json);
  if (!parsed.success) throw new Error(TRY_AGAIN);
  // Signing in left pieces from this device out: kept until the drawer has said so, because the read that merged may
  // be the header's, long before the shopper opens the bag.
  if (parsed.data.merge_full) {
    try {
      window.localStorage.setItem(MERGE_FULL, "1");
    } catch {
      // Storage refused (a private window): the drawer may then miss the note, which only costs the words.
    }
  }
  return parsed.data;
}

/** What a shopper is told when signing in left some of this device's pieces out (the bag holds 20 at most). */
export const MERGE_FULL_NOTE = "Some pieces from this device could not be added. Your bag holds 20 different pieces at most.";

/** Remembers, until the drawer shows it, that signing in left some of this device's pieces out. */
export const MERGE_FULL = "nv-bag-merge-full";

/**
 * The bag, rechecked by the store. Empty until this browser has one. It is read again when the shopper comes back to
 * the tab, and the open bag passes a short freshFor so opening it always shows today's prices and stock.
 */
export function useBag(freshFor = 30_000) {
  const client = useQueryClient();
  return useQuery({
    queryKey: BAG_QUERY,
    queryFn: () => (hasBag() ? send("GET", "/api/bag") : Promise.resolve(EMPTY_BAG)),
    staleTime: freshFor,
    // Not while a change is on its way: an older answer would draw over the change the shopper just made.
    refetchOnWindowFocus: () => client.isMutating({ mutationKey: BAG_CHANGE }) === 0,
  });
}

/** The bag could not be read, or waits for a lost connection to come back: never shown as empty, or as loading forever. */
export function bagUnread(read: ReturnType<typeof useBag>): boolean {
  return read.data === undefined && (read.isError || read.fetchStatus === "paused");
}

/**
 * Adding, changing and removing. A change shows at once and the store's answer wins. Changes go to the store one
 * after another (one scope), so quick taps on the stepper never race, and while more are on the way only the last
 * answer is drawn, so the number never jumps back and forth. A refusal reads the bag again from the store once the
 * last change is done, so the drawer always ends on what the store really holds.
 */
export function useBagActions() {
  const client = useQueryClient();
  const { setOpen, setProblem, rememberFocus } = useBagUi();
  const glow = useGlow("buttons");
  // This change is still counted while its own answer is handled, so 1 means no other change is waiting.
  const last = () => client.isMutating({ mutationKey: BAG_CHANGE }) <= 1;

  const done = async (bag: Bag) => {
    if (last()) {
      // A read that left before this change (one resumed when the connection came back) would draw the old bag over it.
      await client.cancelQueries({ queryKey: BAG_QUERY });
      client.setQueryData(BAG_QUERY, bag);
    }
    setProblem("");
  };
  const showAtOnce = async (apply: (bag: Bag) => Bag) => {
    await client.cancelQueries({ queryKey: BAG_QUERY });
    client.setQueryData(BAG_QUERY, apply(client.getQueryData<Bag>(BAG_QUERY) ?? EMPTY_BAG));
  };
  const putBack = (e: Error) => {
    if (last()) void client.invalidateQueries({ queryKey: BAG_QUERY });
    setProblem(e.message);
  };
  const inTurn = { mutationKey: BAG_CHANGE, scope: { id: "bag" } };

  const add = useMutation({
    ...inTurn,
    // Offline, the tap is answered at once: never a jump to checkout minutes later, when the connection is back.
    networkMode: "always",
    // The visit is made known first (as a Notify me join does), so even an add in the first seconds lands on it.
    mutationFn: async ({ variant, quantity, buy }: Adding) => {
      await settle();
      if (buy && hasBag()) {
        const bag = await send("GET", "/api/bag");
        if (bag.lines.some((l) => l.slug === buy.slug && l.size === buy.size && l.colour === buy.colour && !isOut(l))) return bag;
      }
      return send("POST", "/api/bag", { variant, quantity });
    },
    // Add to bag is switched off while it works, which takes the focus away: remember it first, for the drawer's close.
    onMutate: ({ from }) => {
      rememberFocus();
      // The season's light leaves the button now, and the bag opens as it lands.
      return { landed: from && glow && !glow.quiet ? flyToBag(from) : undefined };
    },
    onSuccess: async (bag, { buy }, { landed }) => {
      await landed;
      await done(bag);
      if (!buy) setOpen(true);
    },
  });
  const setQuantity = useMutation({
    ...inTurn,
    mutationFn: ({ line, quantity }: { line: string; quantity: number }) => send("PATCH", `/api/bag/lines/${line}`, { quantity }),
    onMutate: ({ line, quantity }) => showAtOnce((b) => withQuantity(b, line, quantity)),
    onError: (e) => putBack(e),
    onSuccess: done,
  });
  const remove = useMutation({
    ...inTurn,
    mutationFn: ({ line }: { line: string }) => send("DELETE", `/api/bag/lines/${line}`),
    onMutate: ({ line }) => showAtOnce((b) => withoutLine(b, line)),
    onError: (e) => putBack(e),
    onSuccess: done,
  });

  // A redeem code typed in the bag or at checkout, or taken away (""): in turn with the other changes, so an older
  // bag never draws over it. Its refusal is shown beside the code box by the caller, not at the top of the drawer.
  const code = useMutation({
    ...inTurn,
    // Offline, the tap is answered at once ("could not be reached") instead of waiting silently for the connection.
    networkMode: "always",
    mutationFn: ({ text }: { text: string }) => (text ? send("POST", "/api/bag/code", { code: text }) : send("DELETE", "/api/bag/code")),
    onSuccess: async (bag) => {
      await done(bag);
      // The product page's code prices follow the new code, or go.
      void client.invalidateQueries({ queryKey: CODE_PRICES });
    },
    // Changes waiting behind it still end on what the store holds; the words are said beside the code box.
    onError: () => {
      if (last()) void client.invalidateQueries({ queryKey: BAG_QUERY });
    },
  });

  return { add, setQuantity, remove, code };
}
