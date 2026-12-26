import { describe, expect, it } from "vitest";

import { leanAt, newGarland, stepGarland, SWAY_LIMIT } from "./garland-physics";

// A stretch of fir in parts 0.2 apart, with one hook that starts in its middle (part 10).
const XS = Array.from({ length: 21 }, (_, j) => (j - 10) * 0.2);
type Hook = { x: number; swing: number };
const run = (g: ReturnType<typeof newGarland>, seconds: number, hook: Hook, speed = 0, calm = false) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    hook.x += speed / 60;
    stepGarland(g, XS, 1, () => hook.x, () => hook.swing, 0.5, 1 / 60, calm);
  }
};
/** The fir as it stands round a hook that has been still for a long while. */
const settled = (hook: Hook) => {
  const g = newGarland();
  run(g, 8, hook);
  return g;
};

describe("the garland on the rail (W5): fir that stays on the rod and answers the hooks like grass", () => {
  it("parts round a hook that stands in it, away to either side", () => {
    const g = settled({ x: 0, swing: 0 });
    expect(g.a[9]).toBeLessThan(-0.05);
    expect(g.a[11]).toBeGreaterThan(0.05);
    expect(Math.abs(g.a[10])).toBeLessThan(0.01);
    expect(g.still).toBe(true);
  });

  it("is swept the way a sliding hook goes, most where the hook is and hardly at all far along the rail", () => {
    const hook = { x: -0.4, swing: 0 };
    const g = settled(hook);
    run(g, 0.3, hook, 2);
    const there = leanAt(g, hook.x, XS[0], 0.2);
    expect(there).toBeGreaterThan(0.15);
    expect(there).toBeGreaterThan(Math.abs(g.a[0]) * 3);
    expect(g.still).toBe(false);
  });

  it("springs back past where it stood and settles once the hook has stopped", () => {
    const hook = { x: -0.4, swing: 0 };
    const g = settled(hook);
    run(g, 0.3, hook, 2);
    let least = Infinity;
    for (let i = 0; i < 90; i++) {
      run(g, 1 / 60, hook);
      least = Math.min(least, leanAt(g, hook.x, XS[0], 0.2));
    }
    expect(least).toBeLessThan(-0.01);
    run(g, 8, hook);
    const rest = settled({ x: hook.x, swing: 0 });
    g.a.forEach((a, j) => expect(a).toBeCloseTo(rest.a[j], 2));
    expect(g.still).toBe(true);
  });

  it("is stirred by a piece that swings on its hook, and rolls round the rod with it", () => {
    const g = settled({ x: 0, swing: 0 });
    run(g, 0.4, { x: 0, swing: 0.2 });
    expect(g.a[10]).toBeGreaterThan(0.1);
    expect(g.twist).toBeGreaterThan(0);
  });

  it("does not take a hook that jumps (a new size, the first frame) for one that moved through it", () => {
    const hook = { x: -1.6, swing: 0 };
    const g = settled(hook);
    hook.x = 1.6;
    run(g, 1 / 60, hook);
    expect(Math.max(...g.v.map(Math.abs))).toBeLessThan(1.5);
  });

  it("never leans past its limit, however hard the rail is thrown", () => {
    const g = newGarland();
    run(g, 2, { x: 0, swing: 9 }, 30);
    expect(Math.max(...g.a.map(Math.abs))).toBeLessThanOrEqual(SWAY_LIMIT);
  });

  it("stays as it stands when Mission Control picks Quiet or the shopper asked for less movement", () => {
    const hook = { x: 0, swing: 0.2 };
    const g = newGarland();
    run(g, 0.4, hook, 2);
    run(g, 0.1, hook, 2, true);
    expect(g.a.every((a) => a === 0)).toBe(true);
    expect(g.twist).toBe(0);
    expect(g.still).toBe(true);
  });

  it("reads the lean between two parts of the fir", () => {
    const g = newGarland();
    g.a = [0, 0.4, 0.2];
    expect(leanAt(g, 0.5, 0, 1)).toBeCloseTo(0.2);
    expect(leanAt(g, 1.5, 0, 1)).toBeCloseTo(0.3);
    expect(leanAt(g, 9, 0, 1)).toBeCloseTo(0.2);
    expect(leanAt(g, -9, 0, 1)).toBe(0);
  });
});
