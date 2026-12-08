/**
 * Design 5's shared looks for the new store (Phase 19), so every screen draws them the same way.
 */

/** The round button: a 46px circle in the card colour, a little see through with a soft blur, a hairline edge, a small press. */
export const ROUND =
  "relative grid size-11.5 min-w-0 place-items-center rounded-full border border-border bg-card/80 p-0 text-foreground outline-none backdrop-blur-md transition-transform duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring";

/** The main button: an ink pill with its words and an arrow, a small press. For a link or a button alike. */
export const PILL =
  "inline-flex min-h-12 items-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-background outline-none transition-transform duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * Ink as the new store's foreground, for a shared component drawn in ink (team, lookbook) so its names, marks and
 * pins match the page. Put it on the component's frame.
 */
export const V2_INK = "[--ink:var(--foreground)]";

/** The label: semibold, small, spaced capitals in the body font. */
export const LABEL = "text-[0.66rem] font-semibold tracking-[0.16em] uppercase";

/**
 * The home page's Aurora glass (design 18): a frosted card with a faint edge, and on a mouse a soft light that follows
 * the pointer across it (GlassLight sets --mx and --my on anything marked data-glass). CSS only, so a row of cards costs
 * nothing per card. The light sits under the card's words (isolate with a negative layer), so it never fades them.
 */
export const GLASS =
  "relative isolate overflow-hidden rounded-card bg-(--glass) shadow-[inset_0_0_0_1px_var(--glass-line),inset_0_1px_0_rgb(255_255_255/0.12)] backdrop-blur-[20px] before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-[radial-gradient(440px_circle_at_var(--mx,50%)_var(--my,0%),var(--spot),transparent_46%)] before:opacity-0 before:mix-blend-soft-light before:transition-opacity before:duration-500 [@media(hover:hover)]:hover:before:opacity-100";
