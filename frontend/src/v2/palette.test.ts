import { describe, expect, it } from "vitest";

import { GREY_SETS } from "@/lib/greys";

import { type Accent, coloursFor, v2CSS } from "./palette";

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Muted words in every grey set Mission Control offers; neutral is today's tokens.css.
const MUTED = {
  light: ["#6b6b6b", ...Object.values(GREY_SETS).map((s) => s.light.muted)],
  dark: ["#a3a3a3", ...Object.values(GREY_SETS).map((s) => s.dark.muted)],
};

describe("the new store's colours (Phase 19b)", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const accent of ["red", "ink"] as Accent[]) {
      it(`keeps every word at 4.5:1 or more, ${theme}, ${accent} highlight`, () => {
        const c = coloursFor(theme, accent);
        const pairs: [string, string, string][] = [];
        for (const [name, bg] of [["page", c.background], ["card", c.card]] as const) {
          pairs.push(["words", c.foreground, bg], ["highlight", c.highlight, bg], ["sale", c.sale, bg], ["ready", c.ready, bg]);
          for (const muted of MUTED[theme]) pairs.push([`muted ${muted} on ${name}`, muted, bg]);
        }
        pairs.push(["words on the highlight fill", c.onHighlight, c.highlightFill]);
        const low = pairs.filter(([, fg, bg]) => contrast(fg, bg) < 4.5).map(([what, fg, bg]) => `${what}: ${fg} on ${bg} ${contrast(fg, bg).toFixed(2)}`);
        expect(low).toEqual([]);
      });
    }
  }

  it("Ink makes the highlight the words' own colour, and the sale stays red", () => {
    const ink = coloursFor("light", "ink");
    expect(ink.highlight).toBe(ink.foreground);
    expect(ink.highlightFill).toBe(ink.foreground);
    expect(ink.onHighlight).toBe(ink.background);
    expect(ink.sale).toBe(coloursFor("light", "red").sale);
  });
});

describe("v2CSS", () => {
  const css = v2CSS("red");

  it("only ever applies inside the new store's frame", () => {
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]).filter((s) => !s.startsWith("@media"));
    expect(selectors.length).toBeGreaterThan(0);
    for (const s of selectors) for (const part of s.split(",")) expect(part, s).toContain(':has([data-store="v2"])');
  });

  it("dresses light, dark and a device in dark mode with no saved choice", () => {
    expect(css).toContain(':root[data-theme="light"]:has([data-store="v2"]){color-scheme:light;--background:#f4f3f0;');
    expect(css).toContain(':root[data-theme="dark"]:has([data-store="v2"]){color-scheme:dark;--background:#0c0c0c;');
    expect(css).toContain('@media (prefers-color-scheme: dark){:root:not([data-theme]):has([data-store="v2"]){color-scheme:dark;');
  });

  it("leaves the greys to Mission Control and the wordmark's pure ink alone", () => {
    for (const t of ["--surface", "--muted-foreground", "--border", "--brand-grey", "--ink:", "--badge"]) expect(css).not.toContain(t);
  });

  it("follows Mission Control's highlight choice", () => {
    expect(css).toContain("--highlight-fill:#b3261e");
    // The headline font follows the display one only inside the frame, so a font picked in Mission Control still applies.
    expect(css).toMatch(/:root:has\(\[data-store="v2"\]\)\{[^}]*--font-headline:var\(--font-display\)/);
    expect(v2CSS("ink")).toContain("--highlight-fill:#151412");
  });
});
