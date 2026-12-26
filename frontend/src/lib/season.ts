/**
 * The store's Christmas and New Year look (FESTIVE-WINDOW-PLAN.md): off, on by hand, or by the dates picked in Mission
 * Control. Which look runs is decided here for the server and the browser alike, from the server's time, never from a
 * shopper's own clock. Anything missing or odd is the everyday store.
 */

import type { SeasonWords } from "./season-words";

export type SeasonLook = "christmas" | "new_year";
/** When one look runs by its dates: from the first moment to the moment it is over. */
export type SeasonRun = { look: SeasonLook; from: number; to: number };
/** Each place its lights can show, switched alone in Mission Control. */
export const PLACES = ["home", "rail", "product", "buttons", "header"] as const;
export type Place = (typeof PLACES)[number];
export type Season = {
  look: "off" | "dates" | SeasonLook;
  runs: SeasonRun[];
  /** Quiet keeps fewer lights, and nothing travels or follows. */
  strength: "full" | "quiet";
  /** Where the lights show. Home is the lit window. */
  where: Record<Place, boolean>;
  /** The piece in the window (a product's address), or empty for the house hat. */
  ledge: string;
  /** Open the dark store for a shopper who never chose a theme. */
  evening: boolean;
  words: Record<SeasonLook, SeasonWords>;
  /** The server's time when the site was read. A kept page may carry an old one, so SeasonMark checks near a change. */
  at: number;
};

/** Every look this season can show: the one on by hand, or each one its dates bring. */
export const looksOf = (s: Season): SeasonLook[] => (s.look === "dates" ? s.runs.map((r) => r.look) : s.look === "off" ? [] : [s.look]);

/** The look at a moment. */
export function lookAt(s: Season, now: number): SeasonLook | "off" {
  if (s.look !== "dates") return s.look;
  return s.runs.find((r) => now >= r.from && now < r.to)?.look ?? "off";
}

/** The next moment the look changes by itself, or null when it never does. */
export function nextChange(s: Season, now: number): number | null {
  const ahead = s.runs.flatMap((r) => [r.from, r.to]).filter((t) => t > now);
  return ahead.length > 0 ? Math.min(...ahead) : null;
}

/** The look a preview link asks for (Mission Control's Season part), or null for the draft's own. */
export const previewLook = (v: unknown): SeasonLook | null => (v === "christmas" || v === "new_year" ? v : null);
