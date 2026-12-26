/**
 * The springs of the garland wound round the trending rail (W4, owner 26 Dec 2026): each light hangs from the rail
 * like a small pendulum. A piece that swings on its hook pulls the lights near it the same way, each light tugs its
 * two neighbours, so the swing runs along the rail and dies away, and the fir rolls a little round the rod with the
 * pieces. Plain numbers only, run once a frame by the scene, the same for both rails.
 */

/** How far a light may swing, in radians. */
export const SWAY_LIMIT = 0.6;

export type Garland = { a: number[]; v: number[]; pull: number[]; twist: number; vtwist: number };

export const newGarland = (): Garland => ({ a: [], v: [], pull: [], twist: 0, vtwist: 0 });

/**
 * One frame. `xs` is where each light hangs along the rail; `at` and `swing` say where each of the `pieces` hangs and
 * how far it swings now (radians); `reach` is how far along the rail a piece's swing is felt. `calm` (Quiet, or a
 * shopper who asked for less movement) keeps every light at rest.
 */
export function stepGarland(g: Garland, xs: readonly number[], pieces: number, at: (i: number) => number, swing: (i: number) => number, reach: number, delta: number, clock: number, calm: boolean) {
  const n = xs.length;
  if (g.a.length !== n) {
    g.a = new Array<number>(n).fill(0);
    g.v = new Array<number>(n).fill(0);
    g.pull = new Array<number>(n).fill(0);
  }
  if (calm) {
    g.a.fill(0);
    g.v.fill(0);
    g.twist = g.vtwist = 0;
    return;
  }
  let mean = 0;
  g.pull.fill(0);
  for (let i = 0; i < pieces; i++) {
    const s = swing(i) || 0;
    const x = at(i) || 0;
    mean += s / Math.max(1, pieces);
    if (s === 0) continue;
    for (let j = 0; j < n; j++) {
      const d = (xs[j] - x) / reach;
      g.pull[j] += s * Math.exp(-d * d);
    }
  }
  // Small fixed steps, like the rail's own springs, so the lights move the same at any frame rate.
  const dt = Math.min(delta, 0.05);
  const steps = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) {
    for (let j = 0; j < n; j++) {
      // A light is lighter than a piece, so it swings wider; the slow breath keeps the garland from ever hanging dead.
      const target = 2.2 * g.pull[j] + 0.03 * Math.sin(clock * 0.9 + xs[j] * 1.7);
      const left = g.a[j - 1] ?? g.a[j];
      const right = g.a[j + 1] ?? g.a[j];
      g.v[j] += (-38 * (g.a[j] - target) - 2.4 * g.v[j] + 55 * (left + right - 2 * g.a[j])) * h;
      g.a[j] += g.v[j] * h;
      if (Math.abs(g.a[j]) > SWAY_LIMIT) {
        g.a[j] = Math.sign(g.a[j]) * SWAY_LIMIT;
        g.v[j] *= -0.25;
      }
    }
    g.vtwist += (-30 * (g.twist - mean * 1.5) - 3 * g.vtwist) * h;
    g.twist += g.vtwist * h;
  }
}
