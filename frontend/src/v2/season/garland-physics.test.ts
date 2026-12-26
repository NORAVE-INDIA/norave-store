import { describe, expect, it } from "vitest";

import { newGarland, stepGarland, SWAY_LIMIT } from "./garland-physics";

const XS = Array.from({ length: 21 }, (_, j) => (j - 10) * 0.2);
const run = (g: ReturnType<typeof newGarland>, seconds: number, swing: number, calm = false) => {
  for (let t = 0; t < seconds; t += 1 / 60) stepGarland(g, XS, 1, () => 0, () => swing, 0.5, 1 / 60, t, calm);
};

describe("the garland on the rail (W4)", () => {
  it("swings with the piece beside it, most where the piece hangs and hardly at all far along the rail", () => {
    const g = newGarland();
    run(g, 0.4, 0.2);
    expect(g.a[10]).toBeGreaterThan(0.1);
    expect(g.a[10]).toBeGreaterThan(Math.abs(g.a[0]) * 4);
    expect(g.twist).toBeGreaterThan(0);
  });

  it("comes back to rest once the piece hangs still", () => {
    const g = newGarland();
    run(g, 0.4, 0.2);
    run(g, 6, 0);
    expect(Math.max(...g.a.map(Math.abs))).toBeLessThan(0.05);
    expect(Math.abs(g.twist)).toBeLessThan(0.01);
  });

  it("never swings past its limit, however hard the rail is thrown", () => {
    const g = newGarland();
    run(g, 2, 9);
    expect(Math.max(...g.a.map(Math.abs))).toBeLessThanOrEqual(SWAY_LIMIT);
  });

  it("hangs still when Mission Control picks Quiet or the shopper asked for less movement", () => {
    const g = newGarland();
    run(g, 0.4, 0.2);
    run(g, 0.1, 0.2, true);
    expect(g.a.every((a) => a === 0)).toBe(true);
    expect(g.twist).toBe(0);
  });
});
