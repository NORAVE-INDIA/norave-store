/**
 * The store's Christmas and New Year look (FESTIVE-WINDOW-PLAN.md): off, on by hand, or by the dates picked in Mission
 * Control. Which look runs is decided here for the server and the browser alike, from the server's time, never from a
 * shopper's own clock. Anything missing or odd is the everyday store.
 */

import type { SeasonWords } from "./season-words";
import type { Side } from "./side/side";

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
  /** Midnight on the last night of the year (W5): whether the window turns, and the piece the New Year's button opens (a product's address, or empty). */
  midnight: { on: boolean; product: string };
  words: Record<SeasonLook, SeasonWords>;
  /** Kept off the women's side. An older Mission Control never sends it, and her lights stay on. */
  men_only: boolean;
  /** The women's side's own words. */
  hers: Record<SeasonLook, SeasonWords>;
  /** The server's time when the site was read. A kept page may carry an old one, so SeasonMark checks near a change. */
  at: number;
};

/**
 * The season as one side of the store shows it. Hers has its own words and its own lights (v2/women/season), has no
 * ledge for a piece to stand on, and stays the everyday store while Mission Control keeps the season off her side.
 */
export const seasonFor = (s: Season, side: Side): Season => (side === "men" ? s : { ...s, look: s.men_only ? "off" : s.look, words: s.hers, ledge: "" });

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

/** How long "Play midnight" stays at Christmas before the year turns. */
const TURNS_IN = 6_000;
const DAY = 86_400_000;

/**
 * The season a preview link shows: either look whatever its dates say, or "midnight", which opens at Christmas and
 * turns to the New Year a few seconds later by the very clock a real midnight uses. A preview is read afresh on each
 * visit, so the season's own time is now.
 */
export function previewSeason(s: Season, v: unknown): Season {
  if (v === "midnight") {
    const turn = s.at + TURNS_IN;
    const runs: SeasonRun[] = [{ look: "christmas", from: 0, to: turn }, { look: "new_year", from: turn, to: turn + DAY }];
    return { ...s, look: "dates", runs, midnight: { ...s.midnight, on: true } };
  }
  const forced = previewLook(v);
  return forced ? { ...s, look: forced, runs: [] } : s;
}
