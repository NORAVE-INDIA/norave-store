/**
 * The new store frame's words shown when Mission Control has published none (Phase 19c, the same defaults Mission
 * Control shows faintly in its card). Only the new store reads them: the spoken names of the dock's Home, Offers and
 * bag buttons, the spoken name of the search button (dock and header) and the search bar's placeholder. Kept in a
 * plain file, not a client one, so the server can read them too.
 */
export const FRAME_WORDS = {
  dock_home: "Home",
  dock_offers: "Offers",
  dock_bag: "Bag",
  search_label: "Search",
  search_placeholder: "Search the store",
} as const;

export type FrameWords = Record<keyof typeof FRAME_WORDS, string>;

/** The longest frame word kept, so an odd published line never runs out of the round search bar. */
export const FRAME_WORD_MAX = 40;
