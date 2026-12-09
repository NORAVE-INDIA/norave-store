/**
 * The store's greys, picked in Mission Control from a fixed set inside the black and white system (S6f). Only the
 * six grey tokens change; background, text, ink and the badge never do. Neutral is today's tokens.css and adds no
 * CSS. Mission Control shows the same set (frontend src/features/site/lib/greys.ts) and checks the key
 * (backend internal/site/theme.go). Every set keeps small grey text at 4.5:1 or more on the background and on both
 * surfaces, light and dark. To add a set, add it here and in both Mission Control lists.
 */

type Steps = { brandGrey: string; surface: string; surfaceStrong: string; muted: string; border: string; borderStrong: string };
type GreySet = { light: Steps; dark: Steps };

/** Exported only so the new store's contrast test (v2/palette.test.ts) checks its words on every set. */
export const GREY_SETS: Readonly<Record<string, GreySet>> = {
  warm: {
    light: { brandGrey: "#7d776f", surface: "#f8f6f3", surfaceStrong: "#efebe5", muted: "#6b645b", border: "#e7e2db", borderStrong: "#d1cac0" },
    dark: { brandGrey: "#948c82", surface: "#161412", surfaceStrong: "#211e1b", muted: "#a9a196", border: "#29251f", borderStrong: "#3d3831" },
  },
  cool: {
    light: { brandGrey: "#767a7e", surface: "#f5f7f8", surfaceStrong: "#ebeef0", muted: "#62676c", border: "#e2e6e9", borderStrong: "#cbd0d4" },
    dark: { brandGrey: "#8c9196", surface: "#121416", surfaceStrong: "#1c1f22", muted: "#a0a6ab", border: "#24282c", borderStrong: "#373c41" },
  },
};

const tokens = (s: Steps) =>
  `--brand-grey:${s.brandGrey};--surface:${s.surface};--surface-strong:${s.surfaceStrong};--muted-foreground:${s.muted};--border:${s.border};--border-strong:${s.borderStrong}`;

/**
 * The CSS that puts the picked greys on every page, or null for neutral or a key the store does not know. Only the
 * fixed table above becomes CSS, so nothing Mission Control sends is written into the page as is. The selectors
 * match tokens.css one for one and come after it, so they win in each theme and with no saved choice.
 */
export function greyCSS(key: string): string | null {
  const set = Object.hasOwn(GREY_SETS, key) ? GREY_SETS[key] : undefined;
  if (!set) return null;
  return `:root,:root[data-theme="light"]{${tokens(set.light)}}:root[data-theme="dark"]{${tokens(set.dark)}}@media (prefers-color-scheme: dark){:root:not([data-theme]){${tokens(set.dark)}}}`;
}
