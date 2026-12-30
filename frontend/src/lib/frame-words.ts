/**
 * The new store frame's words shown when Mission Control has published none (Phase 19c, the same defaults Mission
 * Control shows faintly in its card). Only the new store reads them: the names of the dock's Home, Offers and bag
 * buttons and of the search button (dock and header), shown on the dock's open button and spoken, the search bar's
 * placeholder, and the four promise lines shown on a piece and in the bag (19d). Kept in a plain file, not a client one, so the server can
 * read them too. Both stores read the piece note words (stock_low, stock_left, offer_ends).
 */
export const FRAME_WORDS = {
  dock_home: "Home",
  dock_offers: "Deals",
  dock_bag: "Bag",
  search_label: "Search",
  search_placeholder: "Search the store",
  // The promises on a piece and in the bag (19d), each a decided policy (DECISIONS.md, 18 Nov 2026); the last says
  // before checkout that a gift note can be added there (G4).
  promise_1: "Free delivery on every order",
  promise_2: "One free size exchange",
  promise_3: "Full refund until it leaves us",
  promise_4: "A gift? Add your note at checkout",
  // The product page's Delivery and returns tab (19f2): four short lines from the shipping and refunds pages, then the
  // label before the links to both pages in full. No day counts: the page shows the real dates above, from Mission
  // Control's delivery settings.
  delivery_1: "Packed by hand, sent with care",
  delivery_2: "Pre-orders leave on the date shown",
  delivery_3: "Tracked to your door, step by step",
  delivery_4: "Refunds return the way you paid",
  delivery_read: "Read in full",
  // The line after the code when a shopper arrives with a link that carries one (7a, 9 Dec 2026): "WALK10 is with you,
  // and comes off at checkout".
  code_arrived: "is with you, and comes off at checkout",
  // The note on a piece (store issue #2, owner 18 Dec 2026): the stock line while few are left, and the line while a
  // dated sale runs. {count} and {date} are filled in by the store; Mission Control keeps them in the words.
  stock_low: "Only a few left",
  stock_left: "Only {count} left",
  offer_ends: "Offer ends {date}",
  // The pre-order promise (U6), both stores: under Reserve yours and in checkout's Pay step when the bag holds a
  // pre-order piece. True to the store: pre-orders are paid in full, and calling a batch off refunds every order first.
  preorder_promise: "Paid in full today. If the batch is not made, every rupee comes back to you.",
  // The line under the Journal's title (R5), both stores. Search engines and shared links read it as the page's description.
  journal_intro: "How to choose, wear and care for western pieces, and the stories behind them.",
} as const;

export type FrameWords = Record<keyof typeof FRAME_WORDS, string>;

/** The longest frame word kept, so an odd published line never runs out of the round search bar. */
export const FRAME_WORD_MAX = 40;

/** The whole sentences among the words, and their limits (as Mission Control checks). */
const LONG: Record<string, number> = { preorder_promise: 120, journal_intro: 160 };
export const frameWordMax = (key: string) => LONG[key] ?? FRAME_WORD_MAX;
