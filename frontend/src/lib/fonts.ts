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

// The fonts the store bundles (S6f). Mission Control picks a heading font and a body font from this set by key
// (Mission Control backend internal/site/fonts.go keeps the same keys). Every font here has the rupee sign. The
// house fonts load first; the others are bundled too but only downloaded when a shopper's page uses them.
// To add a font, add its loader and its line here and in Mission Control's two lists.

// All of Gelasio's weights and its italic, since it can also be picked for headlines.
const gelasio = Gelasio({
  variable: "--font-gelasio",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500"],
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
  gelasio,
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

/** Heading fonts by key. "house" (or anything not listed) is the default look: Cormorant Garamond for big headlines, Gelasio for headings. */
const HEADING: Record<string, string> = {
  gelasio: `var(--font-gelasio), ${SERIF}`,
  cormorant: `var(--font-cormorant), ${SERIF}`,
  playfair: `var(--font-playfair), ${SERIF}`,
  "eb-garamond": `var(--font-eb-garamond), ${SERIF}`,
};

/** Body fonts by key. "inter" (or anything not listed) is the default. */
const BODY: Record<string, string> = {
  "dm-sans": `var(--font-dm-sans), ${SANS}`,
  manrope: `var(--font-manrope), ${SANS}`,
  "source-sans": `var(--font-source-sans), ${SANS}`,
};

/** The bundled fonts behind each pickable key, to wait for them before showing the page. */
const PICKED: Record<string, { style: { fontFamily: string } }> = {
  gelasio,
  cormorant,
  playfair,
  "eb-garamond": ebGaramond,
  "dm-sans": dmSans,
  manrope,
  "source-sans": sourceSans,
};

/**
 * A script that runs before the first paint: while a picked font is still downloading, the page shows its skeleton
 * (class fonts-wait on <html>) instead of text in a stand in font that then jumps. It lifts as soon as the fonts
 * are in, or after 3 seconds at most, and does nothing for the house fonts, for fonts already loaded, or without
 * JavaScript. Only fixed family names from this file go into the script.
 */
export function fontWaitScript(fonts: {
  heading: string;
  body: string;
}): string | null {
  const loads = [
    Object.hasOwn(HEADING, fonts.heading) ? PICKED[fonts.heading] : undefined,
    Object.hasOwn(BODY, fonts.body) ? PICKED[fonts.body] : undefined,
  ]
    .filter((f) => f !== undefined)
    .map((f) => `1em ${f.style.fontFamily.split(",")[0]}`);
  if (!loads.length) return null;
  return `(function(){var d=document.documentElement,f=${JSON.stringify(loads)},s=document.fonts;if(!s||!s.load||f.every(function(x){return s.check(x)}))return;d.classList.add("fonts-wait");var done=function(){d.classList.remove("fonts-wait")};Promise.all(f.map(function(x){return s.load(x)})).then(done,done);setTimeout(done,3000)})()`;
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
  const heading = Object.hasOwn(HEADING, fonts.heading)
    ? HEADING[fonts.heading]
    : undefined;
  const body = Object.hasOwn(BODY, fonts.body) ? BODY[fonts.body] : undefined;
  if (heading)
    rules.push(`--font-display:${heading}`, `--font-headline:${heading}`);
  if (body) rules.push(`--font-body:${body}`);
  return rules.length ? `:root{${rules.join(";")}}` : null;
}
