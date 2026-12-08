/**
 * The new store frame's words shown when Mission Control has published none (Phase 19c, the same defaults Mission
 * Control shows faintly in its card): the dock's four spoken names, the search bar's placeholder and the promise
 * row's three lines. Kept in a plain file, not a client one, so the server can read them too.
 */
export const FRAME_WORDS = {
  dock_home: "Home",
  dock_search: "Search",
  dock_offers: "Offers",
  dock_bag: "Bag",
  search_placeholder: "Search the store",
  promise1: "Complimentary delivery",
  promise2: "Cancel until it leaves us",
  promise3: "Made in small batches",
} as const;

export type FrameWords = Record<keyof typeof FRAME_WORDS, string>;
