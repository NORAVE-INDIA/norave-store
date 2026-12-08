import { afterEach, describe, expect, it, vi } from "vitest";

import { targets } from "./rail-layout";
import { newMotion, newParts, newRailState, stepRail } from "./rail-physics";

const LAY = { scale: 1, carousel: false };
const N = 5;
const VIEW_W = 9;
const FRAME = 1 / 60;

type S = ReturnType<typeof newRailState>;
type M = ReturnType<typeof newMotion>;

/** Runs the rail for a number of frames of 1/60 of a second, calling `each` after every frame. */
function run(s: S, m: M, frames: number, each?: () => void) {
  for (let f = 0; f < frames; f++) {
    stepRail(s, m, newParts(), N, LAY, 1, VIEW_W, FRAME);
    each?.();
  }
}

/** Lets the pieces go and records the frame each one first moves, checking at every frame that none passes another. */
function arrive(seed: number) {
  let x = seed;
  vi.spyOn(Math, "random").mockImplementation(() => (x = (x * 16807) % 2147483647) / 2147483647);
  const s = { ...newRailState(), slideIn: true };
  const m = newMotion();
  run(s, m, 1);
  const start = [...s.x];
  s.letGo = true;
  const home = targets(N, LAY, null, 0);
  const moved: number[] = Array(N).fill(-1);
  let frame = 0;
  let crowded = false;
  let landedAt = -1;
  let firstHome = -1;
  run(s, m, 420, () => {
    frame++;
    if (firstHome < 0 && Math.abs(s.x[0] - home[0]) < 0.05) firstHome = frame;
    s.x.forEach((v, i) => {
      if (moved[i] < 0 && v < start[i] - 1e-6) moved[i] = frame;
    });
    // Never nearer a neighbour than the two will hang, so no piece covers another.
    for (let i = 1; i < N; i++) if (s.x[i] - s.x[i - 1] < home[i] - home[i - 1] - 0.02) crowded = true;
    if (landedAt < 0 && s.arrived) landedAt = frame;
  });
  vi.restoreAllMocks();
  return { s, moved, crowded, landedAt, firstHome };
}

describe("the new store's rail arrival", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps the pieces out of sight until let go", () => {
    const s = { ...newRailState(), slideIn: true };
    run(s, newMotion(), 30);
    expect(s.x.every((x) => x === VIEW_W / 2 + LAY.scale)).toBe(true);
    expect(s.arrived).toBe(false);
  });

  it("brings the first piece, then the second, holds a beat, then the rest one by one, and lands them all", () => {
    // Forty different visits, so a rare draw of slow and springy pieces is covered too.
    for (let seed = 1; seed < 4000; seed += 100) {
      const { s, moved, crowded, landedAt, firstHome } = arrive(seed);
      // The first piece rides in quickly: at its place within about two thirds of a second.
      expect(firstHome).toBeGreaterThan(0);
      expect(firstHome).toBeLessThanOrEqual(42);
      const gaps = moved.slice(1).map((f, i) => f - moved[i]);
      // In order, leftmost first.
      expect(gaps.every((g) => g > 0)).toBe(true);
      // The beat after the second is the longest wait.
      expect(gaps[1]).toBeGreaterThan(Math.max(gaps[0], ...gaps.slice(2)));
      expect(crowded).toBe(false);
      // Landed only after the last piece set off, so the turn taking never starts mid arrival.
      expect(landedAt).toBeGreaterThan(moved[N - 1]);
      // The whole arrival is short: every piece home within two and a half seconds (owner, 8 Dec 2026).
      expect(landedAt).toBeLessThanOrEqual(150);
      const home = targets(N, LAY, null, 0);
      s.x.forEach((x, i) => expect(x).toBeCloseTo(home[i], 2));
    }
  });

  it("changes the rhythm from one visit to the next", () => {
    expect(arrive(7).moved).not.toEqual(arrive(42).moved);
  });

  it("leans each of the new store's pieces its own way when the first turns to face you, while today's lean as one", () => {
    const peaks = (slideIn: boolean) => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const s = { ...newRailState(), slideIn, letGo: true };
      const m = newMotion();
      run(s, m, 420);
      s.active = 0;
      const peak: number[] = Array(N).fill(0);
      run(s, m, 90, () => m.swing.forEach((a, i) => (peak[i] = Math.max(peak[i], Math.abs(a)))));
      vi.restoreAllMocks();
      return peak.slice(1).map((p) => p.toFixed(3));
    };
    // Every piece that makes room leans to its own angle.
    expect(new Set(peaks(true)).size).toBe(N - 1);
    // Today's store keeps its rail exactly as it was.
    expect(new Set(peaks(false)).size).toBe(1);
  });

  it("hangs the pieces in place at once for a shopper who asks for less motion, and in today's store", () => {
    const home = targets(N, LAY, null, 0);
    const still = { ...newRailState(), slideIn: true, still: true };
    run(still, newMotion(), 1);
    still.x.forEach((x, i) => expect(x).toBeCloseTo(home[i], 6));
    const today = newRailState();
    run(today, newMotion(), 1);
    today.x.forEach((x, i) => expect(x).toBeCloseTo(home[i], 6));
  });
});
