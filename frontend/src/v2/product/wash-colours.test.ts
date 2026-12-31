import { describe, expect, it } from "vitest";

import { contrast } from "@/test/contrast";

import { PALETTE } from "../palette";
import { H, W, washed } from "./wash-colours";

const photo = (r: number, g: number, b: number) => {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) px.set([r, g, b, 255], i * 4);
  return px;
};
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** The colour a shopper sees in the middle of the wash, over the page. */
const seen = (rgb: [number, number, number], dark: boolean) => {
  const px = washed(photo(...rgb), dark).subarray((20 * W + 16) * 4);
  const page = PALETTE[dark ? "dark" : "light"].background;
  return [0, 1, 2].map((c) => (px[c] * px[3] + Number.parseInt(page.slice(1 + c * 2, 3 + c * 2), 16) * (255 - px[3])) / 255);
};

describe("the photo's colours behind a piece", () => {
  it.each([[255, 255, 255], [0, 0, 0], [20, 160, 60], [190, 20, 20], [250, 230, 40], [30, 60, 200]] as [number, number, number][])("keeps every word on the page readable over %i %i %i", (...rgb) => {
    for (const [dark, quiet] of [[true, "#a3a3a3"], [false, "#6b6b6b"]] as const) {
      const { foreground, highlight, sale, ready } = PALETTE[dark ? "dark" : "light"];
      for (const word of [quiet, foreground, highlight, sale, ready]) expect(contrast(word, hex(seen(rgb, dark)))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the photo's own colour, and by day leaves the page alone behind a white or black photo", () => {
    for (const dark of [true, false]) {
      const [r, g, b] = seen([20, 160, 60], dark);
      expect(g).toBeGreaterThan(r + 8);
      expect(g).toBeGreaterThan(b + 8);
    }
    expect(hex(seen([255, 255, 255], false))).toBe(PALETTE.light.background);
    expect(hex(seen([0, 0, 0], false))).toBe(PALETTE.light.background);
  });

  it("runs one colour softly into the next", () => {
    const px = photo(200, 0, 0);
    for (let i = 0; i < W * H; i++) if (i % W >= W / 2) px.set([0, 0, 200], i * 4);
    const row = [...washed(px, true).subarray(20 * W * 4, 21 * W * 4)].filter((_, i) => i % 4 === 0);
    const steps = row.slice(1).map((v, i) => Math.abs(v - row[i]));
    expect(row[0]).toBeGreaterThan(row[W - 1] + 30);
    expect(Math.max(...steps)).toBeLessThan(25);
  });
});
