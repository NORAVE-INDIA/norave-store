/**
 * The new store's colours and shape (Phase 19b), from designs 5 (Reel) and 23 (Maison), with Maison's gold
 * swapped for red (owner, 8 Dec 2026). They apply only while a page of the new store is open: every rule waits for
 * the frame's [data-store="v2"] mark, so today's store never changes. The six greys are not here; they still come
 * from Mission Control's grey sets (lib/greys.ts) over tokens.css. The wordmark keeps the brand's pure ink.
 */

export type Colours = {
  /** the page: Reel's warm paper by day, Maison's black at night */
  background: string;
  /** words, Maison's ink by day and its cream at night */
  foreground: string;
  /** cards, sheets and the dock, a step off the page */
  card: string;
  /** the house highlight as words on the page or a card */
  highlight: string;
  /** the highlight as a fill (the buy button), and the words on it */
  highlightFill: string;
  onHighlight: string;
  /** a saving and the sale badge: always red, whichever highlight Mission Control picks */
  sale: string;
  /** Ready to ship */
  ready: string;
};

export const PALETTE: { light: Colours; dark: Colours } = {
  light: {
    background: "#f4f3f0",
    foreground: "#151412",
    card: "#ffffff",
    highlight: "#b3261e",
    highlightFill: "#b3261e",
    onHighlight: "#ffffff",
    sale: "#b3261e",
    ready: "#2c7a55",
  },
  dark: {
    background: "#0c0c0c",
    foreground: "#f0ebe1",
    card: "#151514",
    highlight: "#f0605f",
    highlightFill: "#c62828",
    onHighlight: "#ffffff",
    sale: "#f0605f",
    ready: "#7fc8a0",
  },
};

/**
 * The home page's glass (design 18, owner 8 Dec 2026): the frosted glass its cards are made of, the glass's edge and
 * the brighter line along its top, and the soft light that follows the pointer across a card. The page keeps its own colour behind it.
 */
export const AURORA = {
  light: { glass: "rgb(255 255 255 / 0.62)", glassLine: "rgb(0 0 0 / 0.09)", glassTop: "rgb(255 255 255 / 0.7)", spot: "rgb(255 255 255 / 0.9)" },
  dark: { glass: "rgb(255 255 255 / 0.045)", glassLine: "rgb(255 255 255 / 0.1)", glassTop: "rgb(255 255 255 / 0.12)", spot: "rgb(255 255 255 / 0.16)" },
};

const auroraVars = (a: (typeof AURORA)["light"]) =>
  `--glass:${a.glass};--glass-line:${a.glassLine};--glass-top:${a.glassTop};--spot:${a.spot}`;

/** Mission Control's highlight choice under Theme: the house red, or the ink itself. */
export type Accent = "red" | "ink";

/** The colours for one theme with Mission Control's highlight applied: Ink turns the highlight into the words' colour. */
export function coloursFor(theme: keyof typeof PALETTE, accent: Accent): Colours {
  const c = PALETTE[theme];
  return accent === "ink" ? { ...c, highlight: c.foreground, highlightFill: c.foreground, onHighlight: c.background } : c;
}

const vars = (c: Colours) =>
  `--background:${c.background};--foreground:${c.foreground};--primary:${c.foreground};--primary-foreground:${c.background};--ring:${c.foreground};--card:${c.card};--highlight:${c.highlight};--highlight-fill:${c.highlightFill};--on-highlight:${c.onHighlight};--sale:${c.sale};--ready:${c.ready}`;

// The mark the new store's frame carries. :has() on the root lets the page behind the frame take the paper too.
const V2 = ':has([data-store="v2"])';

/**
 * The CSS that dresses the new store: colours for light, dark and a device in dark mode with no saved choice, and
 * the rounder shape. Only the fixed table above becomes CSS. Each selector is one step more exact than its
 * tokens.css twin, so it wins wherever the frame is open and nowhere else.
 */
export function v2CSS(accent: Accent): string {
  const light = `${vars(coloursFor("light", accent))};${auroraVars(AURORA.light)}`;
  const dark = `${vars(coloursFor("dark", accent))};${auroraVars(AURORA.dark)}`;
  return (
    `:root${V2},:root[data-theme="light"]${V2}{color-scheme:light;${light}}` +
    `:root[data-theme="dark"]${V2}{color-scheme:dark;${dark}}` +
    `@media (prefers-color-scheme: dark){:root:not([data-theme])${V2}{color-scheme:dark;${dark}}}` +
    // Everything in the two theme fonts: the third, headline font (reading pages, pages not yet redrawn) takes the display one.
    `:root${V2}{--radius-card-v2:22px;--radius-inner-v2:16px;--lift:0 18px 40px -20px rgb(0 0 0 / 0.45);--font-headline:var(--font-display)}` +
    `@media (min-width: 768px){:root${V2}{--radius-card-v2:28px}}`
  );
}
