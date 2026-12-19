"use client";

import { useReducedMotion } from "motion/react";
import { createContext, useContext, useEffect, useState } from "react";

import type { SellState, Stock } from "@/lib/api/products";
import { FRAME_WORDS, type FrameWords } from "@/lib/frame-words";
import { cn } from "@/lib/utils";

import { type NoteWords, pieceNote } from "./stock-label";

/** The words on every piece: its notes, and the pre-order promise under Reserve yours and at Pay (U6). */
export type PieceWords = NoteWords & Pick<FrameWords, "preorder_promise">;

const Words = createContext<PieceWords>(FRAME_WORDS);

/** The piece words Mission Control published, for every piece on the page (the site frame holds it). */
export function NoteWordsProvider({ words, children }: { words: PieceWords; children: React.ReactNode }) {
  return <Words value={words}>{children}</Words>;
}

/** The piece words in use: Mission Control's, or the store's own outside the site frame. */
export function useNoteWords(): PieceWords {
  return useContext(Words);
}

/** How long a note takes to fade, the length of the CSS transition below. */
const FADE_MS = 300;
/** setTimeout fires at once past about 24.8 days, so a far end is not waited for: no page stays open that long. */
const MAX_WAIT_MS = 2 ** 31 - 1;

/**
 * Whether a dated offer still runs on this page, and whether it is fading out. The server only sends a live offer,
 * so it starts on; at its end it fades, then goes, without a reload. A page served from cache after the end turns
 * it off at once.
 * shortcut: the price beside it comes from cached pages and can show the sale price for about 90 seconds after the
 * end (API cache 30s plus page cache 60s), while the bag and checkout already charge the regular price; tie the page
 * caches to the sale's end if shoppers ever notice.
 */
export function useOfferOn(endsAt: string | null | undefined): { on: boolean; leaving: boolean } {
  const reduced = useReducedMotion();
  const [leavingFor, setLeavingFor] = useState<string | null>(null);
  const [endedFor, setEndedFor] = useState<string | null>(null);
  useEffect(() => {
    const end = endsAt ? Date.parse(endsAt) : Number.NaN;
    if (!endsAt || Number.isNaN(end)) return;
    const wait = end - Date.now();
    if (wait > MAX_WAIT_MS) return;
    let gone: number | undefined;
    const leave = window.setTimeout(
      () => {
        setLeavingFor(endsAt);
        gone = window.setTimeout(() => setEndedFor(endsAt), reduced ? 0 : FADE_MS);
      },
      Math.max(0, wait),
    );
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(gone);
    };
  }, [endsAt, reduced]);
  const live = !!endsAt && endedFor !== endsAt;
  return { on: live, leaving: live && leavingFor === endsAt };
}

/**
 * A piece's one note (store issue #2): Sold out, the live offer's end, or the stock line, in Mission Control's words.
 * A new note fades in and an ending offer fades out, with CSS only, as a grid can hold many pieces.
 */
export function PieceNote({
  stock,
  left,
  offerEndsAt,
  sellState,
  as: Tag = "span",
  className,
}: {
  stock: Stock;
  left?: number | null;
  offerEndsAt?: string | null;
  sellState: SellState;
  as?: "span" | "p";
  className?: string;
}) {
  const words = useNoteWords();
  const offer = useOfferOn(offerEndsAt);
  const text = pieceNote(stock, left, offerEndsAt, sellState, offer.on, words);
  if (!text) return null;
  // Only the offer line fades out at its end; Sold out or a stock line in its place stays put.
  const fading = offer.leaving && text !== pieceNote(stock, left, offerEndsAt, sellState, false, words);
  return (
    <Tag
      key={text}
      className={cn(className, "transition-opacity duration-300 ease-out starting:opacity-0 motion-reduce:transition-none", fading && "opacity-0")}
    >
      {text}
    </Tag>
  );
}
