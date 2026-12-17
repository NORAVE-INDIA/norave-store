import type { SellState, Stock } from "@/lib/api/products";
import { FRAME_WORDS, type FrameWords } from "@/lib/frame-words";
import { formatOfferEnd } from "@/lib/format/date";

/** The words of a piece's note, from Mission Control's frame words (store issue #2). */
export type NoteWords = Pick<FrameWords, "stock_low" | "stock_left" | "offer_ends">;

/** A published line with its blank filled in; the store's own line when the published one lost its blank. */
function fill(line: string, blank: string, value: string, fallback: string): string {
  return (line.includes(blank) ? line : fallback).replaceAll(blank, value);
}

/** Quiet words for a stock state, or null when there is nothing to say. Never colour alone. */
export function stockLabel(stock: Stock, left?: number | null, words: NoteWords = FRAME_WORDS): string | null {
  if (stock === "sold_out") return "Sold out";
  if (stock === "low") return left ? fill(words.stock_left, "{count}", String(left), FRAME_WORDS.stock_left) : words.stock_low;
  return null;
}

/** "Offer ends 24 Dec, 6:00 PM" for a dated sale, or null when there is none or its end cannot be read. */
export function offerLine(endsAt: string | null | undefined, words: NoteWords = FRAME_WORDS): string | null {
  const when = endsAt ? formatOfferEnd(endsAt) : "";
  return when ? fill(words.offer_ends, "{date}", when, FRAME_WORDS.offer_ends) : null;
}

/** Only a piece that is ready to ship has stock to talk about. Notify me and Pre-order never say sold out or few left. */
export function stockToShow(state: SellState, stock: Stock): Stock {
  return state === "ready" ? stock : "in_stock";
}

/**
 * The one note a card shows: Sold out always wins, then a live offer (never on a Notify me piece, which cannot be
 * bought yet), then the stock line. `offerOn` is false once the offer's end has passed on the page.
 */
export function pieceNote(stock: Stock, left: number | null | undefined, endsAt: string | null | undefined, state: SellState, offerOn: boolean, words: NoteWords = FRAME_WORDS): string | null {
  if (stock === "sold_out") return stockLabel(stock);
  const offer = state !== "notify" && offerOn ? offerLine(endsAt, words) : null;
  return offer ?? stockLabel(stock, left, words);
}
