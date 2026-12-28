import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrast, over } from "@/test/contrast";

import { DAY, NIGHT } from "./colour-field";

const css = readFileSync(join(process.cwd(), "src/styles/women.css"), "utf8");

/** The colours of one theme, read out of women.css itself. */
function theme(selector: string): Record<string, string> {
  const block = css.slice(css.indexOf(selector));
  return Object.fromEntries([...block.slice(0, block.indexOf("}")).matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}
const THEMES = [
  ["by day", theme(':root[data-side="women"][data-side]:has('), DAY],
  ["at night", theme(':root[data-side="women"][data-theme="dark"]:has('), NIGHT],
] as const;

describe.each(THEMES)("her colours %s", (_when, c, ramp) => {
  const wall = ramp.map(([, hex]) => hex);
  // A word can stand on the bare wall, or on any glass over it.
  const grounds = [...wall, ...["surface", "surface-strong", "frame", "plate", "plate-solid"].flatMap((g) => wall.map((w) => over(c[g], w))), c.card, c.background, c["field-base"]];

  it.each(["foreground", "muted-foreground", "highlight", "sale", "ready", "success", "danger"])("%s reads on every part of the wall and its glass", (word) => {
    const low = grounds.filter((g) => contrast(c[word], g) < 4.5).map((g) => `${c[word]} on ${g} ${contrast(c[word], g).toFixed(2)}`);
    expect(low).toEqual([]);
  });

  it("the filled buttons and marks read too, and the focus ring shows on the whole wall", () => {
    expect(contrast(c["primary-foreground"], c.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c["on-highlight"], c["highlight-fill"])).toBeGreaterThanOrEqual(4.5);
    for (const w of wall) expect(contrast(c.ring, w), `ring on ${w}`).toBeGreaterThanOrEqual(3);
  });

  it("the still wall is made of the same colours as the moving one", () => {
    const still = [...c["field-rest"].matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0]);
    expect(still.length).toBeGreaterThan(4);
    for (const hex of still) expect(wall).toContain(hex);
  });
});
