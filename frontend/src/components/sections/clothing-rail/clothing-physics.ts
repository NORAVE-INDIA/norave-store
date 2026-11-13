/**
 * The clothing rail's physics (S6g): pieces slide along the rail on springs, turn from side-on to facing you,
 * swing on their hook when pushed and their leather tag sways after them. Plain numbers only, so it is tested
 * without a browser and the view writes the result straight to the elements (never through React state).
 *
 * Adapted from the open "ClothingRailHero" component (21st.dev), rewritten for NORAVE: no drawn clothes, real
 * cut-outs, leather hangers and straps.
 */

/** Each piece is drawn in a 200 by 310 box: the hook sits at the top centre. */
export const VB_W = 200;
export const VB_H = 310;
export const ASPECT = VB_W / VB_H;
/** How far round a piece is turned while it rests on the rail, in degrees. */
export const REST = -70;
export const PERSPECTIVE = 1100;
/** Space between pieces, as a share of their height. */
export const GAP = 0.035;
const MAX_H = 400;
/** Below this piece height the rail becomes a strip to swipe, one piece in front. */
const MIN_WIDE_H = 200;
const CAROUSEL_H = 340;
/** How wide a piece is side-on, as a share of its box: a side picture is thin, a front picture turned away less so. */
export const SIDE_WIDTH = { side: 0.3, turned: 0.4 } as const;

export type Layout = { width: number; h: number; carousel: boolean };

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** How much rail a piece takes at an angle: its side width at rest, its full width facing you. */
export function footprint(h: number, angle: number, sideW: number): number {
  const e = clamp(1 - angle / REST, 0, 1);
  const ease = e * e * (3 - 2 * e);
  return h * ASPECT * (sideW + (0.94 - sideW) * ease);
}

/** The piece size and whether the rail is a swipe strip, for a rail this wide. */
export function measure(width: number, sideWidths: readonly number[]): Layout {
  const count = Math.max(1, sideWidths.length);
  const sideW = sideWidths.reduce((a, w) => a + w, 0) / count;
  const restK = footprint(1, REST, sideW) + GAP;
  const frontK = footprint(1, 0, sideW) + GAP;
  const fit = (width - 24) / (count * restK + (frontK - restK));
  const carousel = fit < MIN_WIDE_H;
  const h = carousel ? Math.min(CAROUSEL_H, Math.max(220, width * 0.86)) : Math.min(MAX_H, fit);
  return { width, h: Math.round(h), carousel };
}

/** Where each piece's centre rests: packed and centred on the rail, or with the front one centred on a strip. */
export function targets(layout: Layout, sideWidths: readonly number[], front: number | null): number[] {
  const { h, width, carousel } = layout;
  const feet = sideWidths.map((w, i) => footprint(h, i === front ? 0 : REST, w) + h * GAP);
  if (carousel) {
    const c = front ?? 0;
    const xs = feet.map(() => 0);
    xs[c] = width / 2;
    for (let i = c + 1; i < feet.length; i++) xs[i] = xs[i - 1] + (feet[i - 1] + feet[i]) / 2;
    for (let i = c - 1; i >= 0; i--) xs[i] = xs[i + 1] - (feet[i + 1] + feet[i]) / 2;
    return xs;
  }
  let cursor = (width - feet.reduce((a, f) => a + f, 0)) / 2;
  return feet.map((f) => {
    const x = cursor + f / 2;
    cursor += f;
    return x;
  });
}

/** The moving parts. One entry per piece in every list. */
export type Sim = {
  x: number[]; vx: number[]; tx: number[];
  turn: number[]; vturn: number[]; tturn: number[];
  swing: number[]; vswing: number[];
  tag: number[]; vtag: number[];
  /** The piece being dragged, or -1. */
  drag: number;
  /** Until this time (ms) a pushed piece may stay off its place. */
  free: number;
};

export function newSim(): Sim {
  return { x: [], vx: [], tx: [], turn: [], vturn: [], tturn: [], swing: [], vswing: [], tag: [], vtag: [], drag: -1, free: 0 };
}

/** Sets where every piece should go, jumping there at once on the first layout or with reduced motion. */
export function aim(sim: Sim, layout: Layout, sideWidths: readonly number[], front: number | null, offset: number, jump: boolean) {
  const xs = targets(layout, sideWidths, front);
  for (let i = 0; i < sideWidths.length; i++) {
    sim.tx[i] = xs[i] + offset;
    sim.tturn[i] = i === front ? 0 : REST;
    if (jump || sim.x[i] === undefined) {
      sim.x[i] = sim.tx[i];
      sim.vx[i] = 0;
      sim.turn[i] = sim.tturn[i];
      sim.vturn[i] = 0;
      sim.swing[i] ??= 0;
      sim.vswing[i] ??= 0;
      sim.tag[i] = 0;
      sim.vtag[i] = 0;
    }
  }
  sim.x.length = sideWidths.length;
}

/** Pushes a piece so it swings. */
export function push(sim: Sim, i: number, amount: number) {
  if (i < 0 || i >= sim.x.length) return;
  sim.vswing[i] = (sim.vswing[i] ?? 0) + amount;
}

/**
 * Moves everything on by dt seconds and says whether anything is still moving. Pieces never overlap: a dragged
 * piece pushes its neighbours along, and on the wide rail none leaves the ends.
 */
export function step(sim: Sim, dt: number, now: number, layout: Layout, sideWidths: readonly number[]): boolean {
  const n = sideWidths.length;
  const { h, width, carousel } = layout;
  const sub = 2;
  const sdt = dt / sub;
  for (let k = 0; k < sub; k++) {
    for (let i = 0; i < n; i++) {
      const before = sim.vx[i];
      if (i !== sim.drag) {
        const restoring = now > sim.free;
        const stiff = restoring ? 130 : 0;
        const damp = restoring ? 2 * Math.sqrt(130) * 0.86 : 3.2;
        sim.vx[i] = before + (-stiff * (sim.x[i] - sim.tx[i]) - damp * before) * sdt;
        sim.x[i] += sim.vx[i] * sdt;
      }
      const accel = (sim.vx[i] - before) / sdt;
      sim.vturn[i] += (-150 * (sim.turn[i] - sim.tturn[i]) - 2 * Math.sqrt(150) * 0.78 * sim.vturn[i]) * sdt;
      sim.turn[i] += sim.vturn[i] * sdt;
      sim.vswing[i] += (-24 * sim.swing[i] - 2.1 * sim.vswing[i] - clamp(accel, -6000, 6000) * 0.0045) * sdt;
      sim.swing[i] = clamp(sim.swing[i] + sim.vswing[i] * sdt, -12, 12);
      sim.vtag[i] += (-46 * (sim.tag[i] - sim.swing[i] * 0.6) - 3.4 * sim.vtag[i] - sim.vswing[i] * 0.9) * sdt;
      sim.tag[i] = clamp(sim.tag[i] + sim.vtag[i] * sdt, -30, 30);
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n - 1; i++) {
        const a = sim.x[i];
        const b = sim.x[i + 1];
        const gap = (footprint(h, sim.turn[i], sideWidths[i]) + footprint(h, sim.turn[i + 1], sideWidths[i + 1])) / 2 + h * 0.012;
        const overlap = gap - (b - a);
        if (overlap <= 0) continue;
        if (i === sim.drag) sim.x[i + 1] = b + overlap;
        else if (i + 1 === sim.drag) sim.x[i] = a - overlap;
        else {
          sim.x[i] = a - overlap / 2;
          sim.x[i + 1] = b + overlap / 2;
        }
        if (sim.vx[i] > sim.vx[i + 1]) {
          const shared = (sim.vx[i] + sim.vx[i + 1]) / 2;
          if (i !== sim.drag) sim.vx[i] = shared;
          if (i + 1 !== sim.drag) sim.vx[i + 1] = shared;
        }
      }
    }
    if (!carousel && n > 0) {
      const edge = h * 0.06;
      const first = edge + footprint(h, sim.turn[0], sideWidths[0]) / 2;
      const last = width - edge - footprint(h, sim.turn[n - 1], sideWidths[n - 1]) / 2;
      if (sim.x[0] < first) [sim.x[0], sim.vx[0]] = [first, Math.abs(sim.vx[0]) * 0.3];
      if (sim.x[n - 1] > last) [sim.x[n - 1], sim.vx[n - 1]] = [last, -Math.abs(sim.vx[n - 1]) * 0.3];
    }
  }
  let busy = sim.drag >= 0 || now < sim.free;
  for (let i = 0; i < n && !busy; i++) {
    busy =
      Math.abs(sim.vx[i]) > 0.4 || (now > sim.free && Math.abs(sim.x[i] - sim.tx[i]) > 0.25) || Math.abs(sim.turn[i] - sim.tturn[i]) > 0.05 ||
      Math.abs(sim.vturn[i]) > 0.05 || Math.abs(sim.swing[i]) > 0.02 || Math.abs(sim.vswing[i]) > 0.05 || Math.abs(sim.tag[i]) > 0.05 || Math.abs(sim.vtag[i]) > 0.08;
  }
  return busy;
}

/** Puts everything exactly in place, for when the motion has died down. */
export function settle(sim: Sim, now: number) {
  for (let i = 0; i < sim.x.length; i++) {
    if (now > sim.free) sim.x[i] = sim.tx[i];
    sim.swing[i] = sim.vswing[i] = sim.tag[i] = sim.vtag[i] = 0;
  }
}

/** The piece under a point on the rail, or null. x and y are measured from the rail's top left. */
export function hit(sim: Sim, layout: Layout, sideWidths: readonly number[], x: number, y: number): number | null {
  if (y < 0 || y > layout.h + 46) return null;
  let best: number | null = null;
  let distance = Infinity;
  for (let i = 0; i < sideWidths.length; i++) {
    const half = footprint(layout.h, sim.turn[i] ?? REST, sideWidths[i]) / 2 + 4;
    const d = Math.abs(x - (sim.x[i] ?? 0));
    if (d < half && d < distance) [best, distance] = [i, d];
  }
  return best;
}

/** How much a turned piece is lit: a little darker side-on, full facing you. */
export function lambert(angle: number): number {
  const r = (angle * Math.PI) / 180;
  return 0.66 + 0.34 * Math.max(0, Math.sin(r) * 0.42 + Math.cos(r) * 0.91);
}
