import {
  Cormorant_Garamond,
  DM_Sans,
  EB_Garamond,
  Gelasio,
  Inter,
  Manrope,
  Playfair_Display,
  Source_Sans_3,
} from "next/font/google";
import localFont from "next/font/local";

// The fonts the store bundles (S6f). Mission Control picks a heading font and a body font from this set by key
// (Mission Control backend internal/site/fonts.go keeps the same keys). Every font here has the rupee sign. The
// house fonts load first; the others are bundled too but only downloaded when a shopper's page uses them.
// To add a font, add its loader and its line here and in Mission Control's two lists.

// The rupee sign lives in the extended sets, 125 KB on every page for one sign. So the house fonts' own sign, cut into a
// file of its own (fonts-rupee/LICENCE.txt), stands first in the house stacks (styles/tokens.css), and the extended
// sets download only for a page that really draws one of their other letters.
const gelasioRupee = localFont({
  src: [
    { path: "./fonts-rupee/gelasio.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts-rupee/gelasio-italic.woff2", weight: "400 700", style: "italic" },
  ],
  variable: "--font-gelasio-rupee",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+20B9" }],
});
const interRupee = localFont({
  src: "./fonts-rupee/inter.woff2",
  variable: "--font-inter-rupee",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+20B9" }],
});
// Gelasio and Cormorant are variable fonts: no weights listed, so each style is one file whatever weight a page draws.
const gelasio = Gelasio({
  variable: "--font-gelasio",
  subsets: ["latin"],
  style: ["normal"],
  display: "swap",
});
// Gelasio's italic (the reading pages' lede) joins the same "Gelasio" family but is not preloaded: no shop page draws
// it, so it downloads only where a page does. Its variable is set on <html> only so its faces are always declared.
const gelasioItalic = Gelasio({
  variable: "--font-gelasio-italic",
  subsets: ["latin", "latin-ext"],
  style: ["italic"],
  display: "swap",
  preload: false,
});
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});
// Headlines only: plain Latin letters (the accented capitals are in it), so its extended set is never preloaded.
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
});
const ebGaramond = EB_Garamond({
  variable: "--font-eb-garamond",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
});
const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin", "latin-ext"],
  display: "swap",
  preload: false,
});
const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "latin-ext"],
  display: "swap",
  preload: false,
});
const sourceSans = Source_Sans_3({
  variable: "--font-source-sans",
  subsets: ["latin", "latin-ext"],
  display: "swap",
  preload: false,
});

/** Every font's CSS variable, set once on <html>. */
export const fontVariables = [
  gelasioRupee,
  interRupee,
  gelasio,
  gelasioItalic,
  inter,
  cormorant,
  playfair,
  ebGaramond,
  dmSans,
  manrope,
  sourceSans,
]
  .map((f) => f.variable)
  .join(" ");

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

type Bundled = { style: { fontFamily: string } };
type Pick = { font: Bundled; cssVar: string };

/**
 * The fonts Mission Control can pick, by key: the bundled font and its CSS variable. "house" heading and "inter"
 * body (or anything not listed) are the default look: Cormorant Garamond for big headlines, Gelasio for headings,
 * Inter for text. This is the one list to change when a font is added.
 */
const HEADING: Record<string, Pick> = {
  gelasio: { font: gelasio, cssVar: "--font-gelasio" },
  cormorant: { font: cormorant, cssVar: "--font-cormorant" },
  playfair: { font: playfair, cssVar: "--font-playfair" },
  "eb-garamond": { font: ebGaramond, cssVar: "--font-eb-garamond" },
};
const BODY: Record<string, Pick> = {
  "dm-sans": { font: dmSans, cssVar: "--font-dm-sans" },
  manrope: { font: manrope, cssVar: "--font-manrope" },
  "source-sans": { font: sourceSans, cssVar: "--font-source-sans" },
};

const picked = (list: Record<string, Pick>, key: string) =>
  Object.hasOwn(list, key) ? list[key] : undefined;

/** The font faces pages draw, to wait for: headlines also use the light weight and italics. */
const HEADING_FACES = ["1em", "300 1em", "italic 1em"];
const BODY_FACES = ["1em", "500 1em"];

/**
 * A script that runs as the page arrives, so text never shows in a stand in font that then jumps: while a picked
 * font downloads the page stays hidden (class fonts-pending on <html>, styles in globals.css), and if it takes more
 * than a moment the plain skeleton shows (class fonts-wait, the page under it inert). Fonts from the cache arrive
 * within that moment, so the skeleton never flashes. It lifts as soon as the fonts are in,
 * or after 3 seconds at most, and does nothing for the house fonts or without JavaScript. Only fixed family names
 * from this file go into the script.
 */
export function fontWaitScript(fonts: {
  heading: string;
  body: string;
}): string | null {
  const family = (p: Pick) => p.font.style.fontFamily.split(",")[0].trim();
  const h = picked(HEADING, fonts.heading);
  const b = picked(BODY, fonts.body);
  const loads = [
    ...(h ? HEADING_FACES.map((f) => `${f} ${family(h)}`) : []),
    ...(b ? BODY_FACES.map((f) => `${f} ${family(b)}`) : []),
  ];
  if (!loads.length) return null;
  return `(function(){var d=document.documentElement,s=document.fonts,f=${JSON.stringify(loads)},c=d.classList,over=false;if(!s||!s.load)return;c.add("fonts-pending");var show=setTimeout(function(){if(!over){c.add("fonts-wait");document.body&&(document.body.inert=true)}},120);var done=function(){if(over)return;over=true;clearTimeout(show);clearTimeout(stop);c.remove("fonts-pending","fonts-wait");document.body&&(document.body.inert=false)};var stop=setTimeout(done,3000);Promise.all(f.map(function(x){return s.load(x)})).then(done,done)})()`;
}

/**
 * The CSS that puts the picked fonts on every page, or null for the house fonts. Only keys from the lists above
 * become CSS, so nothing Mission Control sends is written into the page as is. Headlines and headings take the
 * heading font together; the wordmark keeps Gelasio.
 */
export function fontCSS(fonts: {
  heading: string;
  body: string;
}): string | null {
  const rules: string[] = [];
  const h = picked(HEADING, fonts.heading);
  const b = picked(BODY, fonts.body);
  if (h) {
    const rupee = h.font === gelasio ? "var(--font-gelasio-rupee), " : "";
    const stack = `${rupee}var(${h.cssVar}), ${SERIF}`;
    rules.push(`--font-display:${stack}`, `--font-headline:${stack}`);
  }
  if (b) rules.push(`--font-body:var(${b.cssVar}), ${SANS}`);
  return rules.length ? `:root{${rules.join(";")}}` : null;
}
