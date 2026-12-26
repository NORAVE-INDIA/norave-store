/**
 * Design 5's shared looks for the new store (Phase 19), so every screen draws them the same way.
 */

/** The round button: a 46px circle in the card colour, a little see through with a soft blur, a hairline edge, a small press. */
export const ROUND =
  "relative grid size-11.5 min-w-0 place-items-center rounded-full border border-border bg-card/80 p-0 text-foreground outline-none backdrop-blur-md transition-transform duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring";

/** The main button: an ink pill with its words and an arrow, a small press, its edge warm while the season is lit. For a link or a button alike. */
export const PILL =
  "inline-flex min-h-12 items-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-background outline-none transition-[scale,box-shadow] duration-[120ms,240ms] ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background season-edge";

/**
 * Ink as the new store's foreground, for a shared component drawn in ink (team, lookbook) so its names, marks and
 * pins match the page. Put it on the component's frame.
 */
export const V2_INK = "[--ink:var(--foreground)]";

/** The label: semibold, small, spaced capitals in the body font. */
export const LABEL = "text-[0.66rem] font-semibold tracking-[0.16em] uppercase";

/**
 * Is this the new store's page? For a part drawn by the same code in both stores, read in the browser only. It asks
 * the whole page, as the v2 variant in globals.css does, so a part outside the marked frame still answers the same.
 */
export function inV2Store(): boolean {
  return typeof document !== "undefined" && document.querySelector('[data-store="v2"]') !== null;
}
