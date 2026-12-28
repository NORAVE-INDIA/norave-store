/**
 * The springs of the garland on the trending rail (W4, made again in W5, owner 26 Dec 2026). The garland stays on the
 * rod and the hooks move through it, and it answers the way grass answers someone walking through it: the fir parts
 * round each hook, the fir beside a moving hook is swept the way the hook goes, each part pulls the parts next to it
 * so the sweep runs a little along the rail, and when the hook has passed or stopped the fir springs back, sways and
 * settles. A piece that swings on its hook stirs the fir round it too, and the whole garland rolls a little round the
 * rod. Plain numbers only, run once a frame by the scene, the same for both rails.
 */

/** How far the fir may lean: its tips move this many times their own height along the rail. */
export const SWAY_LIMIT = 0.9;
/** A hook moving this many reaches a second sweeps the fir as far as it goes. */
const FULL_SWEEP = 6;
/** A hook that passes through the fir quickly also knocks it: this much speed for every reach it travels. */
const KNOCK = 2;
/** How far the fir is parted by a hook standing in it, at its most, half a reach to either side. */
const PARTED = 0.5;

export type Garland = { a: number[]; v: number[]; pull: number[]; was: number[]; twist: number; vtwist: number; still: boolean };

export const newGarland = (): Garland => ({ a: [], v: [], pull: [], was: [], twist: 0, vtwist: 0, still: true });

/**
 * One frame. `xs` is where each part of the fir stands along the rail; `at` and `swing` say where each of the `pieces`
 * hangs and how far it swings now (radians); `reach` is how far along the rail a hook is felt. `calm` (Quiet, or a
 * shopper who asked for less movement) keeps the fir at rest. Afterwards `still` says whether the fir has stopped moving.
 */
export function stepGarland(g: Garland, xs: readonly number[], pieces: number, at: (i: number) => number, swing: (i: number) => number, reach: number, delta: number, calm: boolean) {
  const n = xs.length;
  if (g.a.length !== n) {
    g.a = new Array<number>(n).fill(0);
    g.v = new Array<number>(n).fill(0);
    g.pull = new Array<number>(n).fill(0);
  }
  const dt = Math.min(delta, 0.05);
  if (calm || dt <= 0) {
    g.a.fill(0);
    g.v.fill(0);
    for (let i = 0; i < pieces; i++) g.was[i] = at(i) || 0;
    g.twist = g.vtwist = 0;
    g.still = true;
    return;
  }
  let mean = 0;
  g.pull.fill(0);
  for (let i = 0; i < pieces; i++) {
    const x = at(i) || 0;
    // A hook seen for the first time, or one that jumped (a new size), has not moved through anything.
    const moved = g.was[i] === undefined || Math.abs(x - g.was[i]) > reach * 4 ? 0 : x - g.was[i];
    g.was[i] = x;
    const sweep = Math.max(-1, Math.min(1, moved / dt / (reach * FULL_SWEEP)));
    const s = swing(i) || 0;
    mean += s / Math.max(1, pieces);
    const push = sweep * SWAY_LIMIT * 0.8 + s * 2.2;
    for (let j = 0; j < n; j++) {
      const d = (xs[j] - x) / reach;
      if (Math.abs(d) > 3) continue;
      // Swept the way the hook goes, and parted to either side of where it stands.
      const felt = Math.exp(-d * d);
      g.pull[j] += push * felt + PARTED * 2 * d * Math.exp(-4 * d * d);
      g.v[j] += KNOCK * (moved / reach) * felt;
    }
  }
  // Small fixed steps, like the rail's own springs, so the fir moves the same at any frame rate.
  const steps = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / steps;
  let most = 0;
  for (let k = 0; k < steps; k++) {
    for (let j = 0; j < n; j++) {
      const left = g.a[j - 1] ?? g.a[j];
      const right = g.a[j + 1] ?? g.a[j];
      g.v[j] += (-38 * (g.a[j] - g.pull[j]) - 2.4 * g.v[j] + 55 * (left + right - 2 * g.a[j])) * h;
      g.a[j] += g.v[j] * h;
      if (Math.abs(g.a[j]) > SWAY_LIMIT) {
        g.a[j] = Math.sign(g.a[j]) * SWAY_LIMIT;
        g.v[j] *= -0.25;
      }
      if (k === steps - 1) most = Math.max(most, Math.abs(g.v[j]));
    }
    g.vtwist += (-30 * (g.twist - mean * 1.5) - 3 * g.vtwist) * h;
    g.twist += g.vtwist * h;
  }
  g.still = most < 0.01;
}

/** How far the fir leans at `x`, between the two parts either side of it; the parts stand `step` apart from `first`. */
export function leanAt(g: Garland, x: number, first: number, step: number): number {
  const f = Math.max(0, Math.min(g.a.length - 1, (x - first) / step));
  const j = Math.floor(f);
  const a = g.a[j] ?? 0;
  return a + ((g.a[j + 1] ?? a) - a) * (f - j);
}
