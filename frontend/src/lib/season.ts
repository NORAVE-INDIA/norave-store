/**
 * The store's Christmas and New Year look (FESTIVE-WINDOW-PLAN.md): off, on by hand, or by the dates picked in Mission
 * Control. Which look runs is decided here for the server and the browser alike, from the server's time, never from a
 * shopper's own clock. Anything missing or odd is the everyday store.
 */

export type SeasonLook = "christmas" | "new_year";
/** When one look runs by its dates: from the first moment to the moment it is over. */
export type SeasonRun = { look: SeasonLook; from: number; to: number };
export type Season = {
  look: "off" | "dates" | SeasonLook;
  runs: SeasonRun[];
  /** The server's time when the site was read. A kept page may carry an old one, so SeasonMark checks near a change. */
  at: number;
};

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
