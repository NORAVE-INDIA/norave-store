import { describe, expect, it } from "vitest";

import { aim, footprint, hit, measure, newSim, push, REST, settle, SIDE_WIDTH, step, targets } from "./clothing-physics";

const side = (n: number) => Array.from({ length: n }, () => SIDE_WIDTH.turned);

describe("clothing rail physics", () => {
  it("takes more rail facing you than turned away", () => {
    expect(footprint(300, 0, 0.4)).toBeGreaterThan(footprint(300, REST, 0.4));
    expect(footprint(300, REST, 0.3)).toBeLessThan(footprint(300, REST, 0.4));
  });

  it("is a wide rail on a desktop and a swipe strip on a phone", () => {
    expect(measure(1280, side(6)).carousel).toBe(false);
    expect(measure(1280, side(6)).h).toBeLessThanOrEqual(400);
    expect(measure(360, side(12)).carousel).toBe(true);
  });

  it("packs the pieces centred, in order, and centres the front one on a strip", () => {
    const wide = measure(1280, side(5));
    const xs = targets(wide, side(5), null);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect((xs[0] + xs[4]) / 2).toBeCloseTo(640, 0);
    const strip = measure(360, side(8));
    expect(targets(strip, side(8), 3)[3]).toBe(180);
  });

  it("settles into place after a push and never lets two pieces overlap", () => {
    const layout = measure(1280, side(4));
    const sim = newSim();
    aim(sim, layout, side(4), null, 0, true);
    aim(sim, layout, side(4), 1, 0, false);
    push(sim, 0, 40);
    let busy = true;
    let t = 0;
    for (let k = 0; k < 600 && busy; k++) {
      t += 16;
      busy = step(sim, 1 / 60, t, layout, side(4));
      for (let i = 0; i < 3; i++) {
        const gap = (footprint(layout.h, sim.turn[i], 0.4) + footprint(layout.h, sim.turn[i + 1], 0.4)) / 2;
        expect(sim.x[i + 1] - sim.x[i]).toBeGreaterThanOrEqual(gap - 0.5);
      }
    }
    expect(busy).toBe(false);
    settle(sim, t);
    expect(sim.turn[1]).toBeCloseTo(0, 1);
    expect(sim.x).toEqual(sim.tx);
  });

  it("finds the piece under the pointer", () => {
    const layout = measure(1280, side(3));
    const sim = newSim();
    aim(sim, layout, side(3), null, 0, true);
    expect(hit(sim, layout, side(3), sim.x[2], 50)).toBe(2);
    expect(hit(sim, layout, side(3), 2, 50)).toBeNull();
    expect(hit(sim, layout, side(3), sim.x[0], -10)).toBeNull();
  });
});
