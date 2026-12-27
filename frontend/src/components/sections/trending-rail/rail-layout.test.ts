import { describe, expect, it } from "vitest";

import { footprint, HOOK_LEN, layout, nearest, PIECE_H, restTurn, stageHeight, targets } from "./rail-layout";

describe("rail layout", () => {
  it("hangs every piece on one rod on a wide screen, and turns into a swipe strip on a phone", () => {
    // A 1280 px wide stage about 9 units across, 140 px per unit.
    expect(layout(8, 9.1, 3.6, 140).carousel).toBe(false);
    // A 390 px phone, about 2.8 units across.
    expect(layout(8, 2.8, 3.6, 140).carousel).toBe(true);
  });

  it("spaces the pieces in order, centred, with room for the one facing you", () => {
    const l = { scale: 1, carousel: false };
    const rest = targets(5, l, null, 0);
    expect(rest[0]).toBeLessThan(rest[4]);
    expect(rest[0] + rest[4]).toBeCloseTo(0, 6);
    const lifted = targets(5, l, 2, 0);
    expect(lifted[3] - lifted[2]).toBeGreaterThan(rest[3] - rest[2]);
  });

  it("centres the active piece in a swipe strip", () => {
    const xs = targets(6, { scale: 1, carousel: true }, 3, 0);
    expect(xs[3]).toBe(0);
    expect(xs[2]).toBeLessThan(0);
    expect(xs[4]).toBeGreaterThan(0);
  });

  it("finds the piece under a point and nothing past the ends", () => {
    const xs = targets(4, { scale: 1, carousel: false }, null, 0);
    expect(nearest(xs[1], xs, 1, null)).toBe(1);
    expect(nearest(xs[3] + 5, xs, 1, null)).toBeNull();
  });

  it("turns the pieces away by slightly different amounts, and a facing piece takes more room", () => {
    expect(restTurn(0)).not.toBe(restTurn(1));
    expect(footprint(1, 1)).toBeGreaterThan(footprint(1, 0));
  });

  it("makes the stage only as tall as its pieces need on a computer, and never taller than two fifths of the width", () => {
    for (const n of [7, 8, 10]) {
      const h = stageHeight(n);
      const { scale, carousel } = layout(n, 1, h, 1280);
      expect(carousel).toBe(false);
      // Under the rod, which hangs a tenth down, there is room for the pieces and a little sway, not an empty band.
      const left = h * 0.9 - scale * (HOOK_LEN + PIECE_H);
      expect(left).toBeGreaterThan(0.02);
      expect(left).toBeLessThan(0.05);
    }
    expect(stageHeight(8)).toBeLessThan(stageHeight(7));
    expect(stageHeight(1)).toBe(0.4);
    expect(stageHeight(0)).toBe(0.4);
  });
});
