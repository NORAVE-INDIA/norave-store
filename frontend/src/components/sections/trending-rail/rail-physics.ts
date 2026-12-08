import type { Group } from "three";

import { restTurn, targets, type Layout } from "./rail-layout";

/**
 * The springs of the trending rail: pieces slide along the rod to their place,
 * turn to face you, and swing on their hooks when the rod is jolted. Plain
 * functions over plain objects, run once a frame by the scene.
 */

const SWING_LIMIT = 0.21;

/**
 * The new store's arrival (owner, 8 Dec 2026): each piece rides in its own way, a slow glide, a springy landing that
 * swings, a quick snap or a soft drift, as stiffness and damping ratio. Picked fresh on every visit, never the same
 * style twice in a row, each nudged a little so no two arrivals match.
 */
const ARRIVALS = [
  { k: 50, ratio: 1 },
  { k: 110, ratio: 0.5 },
  { k: 170, ratio: 0.8 },
  { k: 75, ratio: 0.7 },
];
/** The first piece travels furthest, so it always rides in quickly and opens the show (owner, 8 Dec 2026). */
const FIRST = { k: 170, ratio: 0.78 };
/**
 * The rhythm (owner, 8 Dec 2026): the first piece comes, the second follows it, the rail holds a beat, then the rest
 * come one by one, all landed in about two seconds. Seconds after the piece before, as [shortest, longest], picked
 * fresh for each piece.
 */
const SECOND = [0.18, 0.28];
const BEAT = [0.45, 0.65];
const ONE_BY_ONE = [0.1, 0.2];

function between([lo, hi]: number[]): number {
  return lo + Math.random() * (hi - lo);
}

type Arrival = { at: number; k: number; damp: number; end: number };

/** How strongly a new store piece answers a jolt of the rod, 0.6 to 1.4, different for each neighbour. */
function hookGain(i: number): number {
  return 0.6 + ((i * 5 + 2) % 7) * (0.8 / 6);
}

/** How fast a new store piece swings back and forth, 0.7 to 1.3, so neighbours drift out of step. */
function hookRate(i: number): number {
  return 0.7 + ((i * 3 + 1) % 5) * 0.15;
}

/** Draws each piece's arrival: when it sets off, its spring, and when it hands over to the rail's own spring. */
function arrivals(n: number, from: number): Arrival[] {
  const out: Arrival[] = [];
  let at = from;
  let last = -1;
  for (let i = 0; i < n; i++) {
    if (i > 0) at += between(i === 1 ? SECOND : i === 2 ? BEAT : ONE_BY_ONE);
    let pick = Math.floor(Math.random() * ARRIVALS.length);
    if (pick === last) pick = (pick + 1) % ARRIVALS.length;
    last = i === 0 ? -1 : pick;
    const style = i === 0 ? FIRST : ARRIVALS[pick];
    const k = style.k * (0.85 + Math.random() * 0.3);
    const ratio = style.ratio * (0.85 + Math.random() * 0.3);
    const w = Math.sqrt(k);
    // Five time constants: the piece is all but home when the rail's own spring takes over.
    out.push({ at, k, damp: 2 * ratio * w, end: at + Math.min(1.2, 5 / (ratio * w)) });
  }
  return out;
}

/**
 * What the rail's pointer and keyboard code and the scene share without a React
 * render per frame. The wrapper writes the wishes (active, drag, swipe, kicks);
 * the scene writes back where everything is and the stage size.
 */
export type RailState = {
  active: number | null;
  centre: number;
  /** Index being dragged along the rod, or -1. */
  drag: number;
  dragX: number;
  /** Offset of the whole strip while a finger swipes it (swipe strip only). */
  swipe: number;
  /** Clock time until which pieces glide instead of springing home, after a fling. */
  free: number;
  /** Swing pushes waiting to be applied, per piece, in radians per second. */
  kicks: number[];
  still: boolean;
  /**
   * The new store's arrival: the pieces wait just past the right of the stage and, once the wrapper lets them go,
   * slide left along the rod into their places one after another, swinging on their hooks as they land. Each of its
   * pieces also hangs its own way, swinging more or less and faster or slower than its neighbours.
   */
  slideIn: boolean;
  /** Set by the wrapper once the rail is properly in view; the pieces set off at the next frame. */
  letGo: boolean;
  // Written by the scene.
  x: number[];
  layout: Layout;
  viewW: number;
  clock: number;
  /** Every piece has landed, so the pieces may start taking turns facing you without crowding one still arriving. */
  arrived: boolean;
};

export function newRailState(): RailState {
  return { active: null, centre: 0, drag: -1, dragX: 0, swipe: 0, free: 0, kicks: [], still: false, slideIn: false, letGo: false, x: [], layout: { scale: 1, carousel: false }, viewW: 1, clock: 0, arrived: false };
}

/** Each piece's moving parts in the scene. */
export type PieceParts = { slot: (Group | null)[]; swing: (Group | null)[]; turn: (Group | null)[]; tag: (Group | null)[] };

export function newParts(): PieceParts {
  return { slot: [], swing: [], turn: [], tag: [] };
}

export function register(parts: PieceParts, kind: keyof PieceParts, index: number, g: Group | null) {
  parts[kind][index] = g;
}

type Motion = { x: number[]; vx: number[]; turn: number[]; vturn: number[]; swing: number[]; vswing: number[]; tag: number[]; vtag: number[]; lastV: number[]; waiting: boolean; arrive: Arrival[] };

export function newMotion(): Motion {
  return { x: [], vx: [], turn: [], vturn: [], swing: [], vswing: [], tag: [], vtag: [], lastV: [], waiting: false, arrive: [] };
}

function spring(x: number, v: number, target: number, k: number, damp: number, dt: number): [number, number] {
  const nv = v + (-k * (x - target) - damp * v) * dt;
  return [x + nv * dt, nv];
}

/**
 * One frame: moves every piece towards where it should hang and paints the
 * scene objects. `rodY` is the height of the rod, `viewW` the stage width.
 */
export function stepRail(s: RailState, m: Motion, parts: PieceParts, n: number, lay: Layout, rodY: number, viewW: number, delta: number) {
  const dt = Math.min(delta, 0.05);
  s.clock += dt;
  s.layout = lay;
  s.viewW = viewW;
  const tx = targets(n, lay, s.active, s.centre).map((x) => x + (lay.carousel ? s.swipe : 0));
  // Just past the right of the stage, where arriving pieces wait out of sight.
  const offstage = viewW / 2 + lay.scale;
  if (m.x.length === 0) m.waiting = s.slideIn;
  // Less motion: the pieces simply hang in their places.
  if (s.still) m.waiting = false;
  for (let i = 0; i < n; i++) {
    if (m.x[i] !== undefined) continue;
    m.x[i] = m.waiting ? offstage : tx[i];
    m.vx[i] = m.vturn[i] = m.swing[i] = m.vswing[i] = m.tag[i] = m.vtag[i] = m.lastV[i] = 0;
    m.turn[i] = restTurn(i);
  }
  // Let go: the leftmost piece sets off first, and each after it at its own moment and in its own way.
  if (m.waiting && s.letGo) {
    m.waiting = false;
    m.arrive = arrivals(n, s.clock);
  }
  s.arrived = !m.waiting && m.arrive.every((a) => s.clock >= a.end);
  const turnTo = (i: number) => (i === s.active ? 0 : restTurn(i));
  if (s.still) {
    for (let i = 0; i < n; i++) {
      m.x[i] = tx[i];
      m.turn[i] = turnTo(i);
      m.swing[i] = m.tag[i] = 0;
    }
    s.kicks.length = 0;
  } else {
    // Small fixed steps keep every spring smooth at any frame rate (60, 90 or 120 a second, or a dropped frame).
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let k = 0; k < steps; k++) {
      for (let i = 0; i < n; i++) {
        const before = m.vx[i];
        if (i === s.drag) {
          // The held piece follows the finger through a stiff spring, so a jumpy pointer never jerks the rail.
          [m.x[i], m.vx[i]] = spring(m.x[i], m.vx[i], s.dragX, 900, 60, h);
        } else if (m.waiting) {
          // Out of sight until the wrapper lets the pieces go.
          m.x[i] = offstage;
          m.vx[i] = 0;
        } else if (m.arrive[i] && s.clock < m.arrive[i].at) {
          // Waiting its turn, still out of sight.
          m.vx[i] = 0;
        } else if (m.arrive[i] && s.clock < m.arrive[i].end) {
          [m.x[i], m.vx[i]] = spring(m.x[i], m.vx[i], tx[i], m.arrive[i].k, m.arrive[i].damp, h);
        } else {
          const gliding = s.clock < s.free;
          [m.x[i], m.vx[i]] = spring(m.x[i], m.vx[i], tx[i], gliding ? 0 : 130, gliding ? 3.2 : 19.6, h);
        }
        [m.turn[i], m.vturn[i]] = spring(m.turn[i], m.vturn[i], turnTo(i), 150, 19, h);
        // The hook's sideways acceleration, smoothed, is what swings the piece.
        const acc = Math.max(-40, Math.min(40, (m.vx[i] - before) / h));
        m.lastV[i] += (acc - m.lastV[i]) * Math.min(1, h * 24);
      }
      // Arriving pieces queue on the rod: a quick one that catches a slow one rides behind it, never through it.
      if (s.drag < 0 && !s.arrived) {
        for (let i = 1; i < m.arrive.length && i < n; i++) {
          // Never nearer than it will hang, so no piece covers another on the way in or as a springy one bounces back.
          const gap = Math.max(0, tx[i] - tx[i - 1]);
          if (m.x[i] - m.x[i - 1] < gap) {
            m.x[i] = m.x[i - 1] + gap;
            m.vx[i] = Math.max(m.vx[i], m.vx[i - 1]);
          }
        }
      }
      // A dragged piece shoulders its neighbours along the rod, and they move at its speed.
      if (s.drag >= 0 && !lay.carousel) {
        const gap = lay.scale * 0.66;
        for (let i = s.drag + 1; i < n; i++) {
          if (m.x[i] - m.x[i - 1] < gap) {
            m.x[i] = m.x[i - 1] + gap;
            m.vx[i] = Math.max(m.vx[i], m.vx[i - 1]);
          }
        }
        for (let i = s.drag - 1; i >= 0; i--) {
          if (m.x[i + 1] - m.x[i] < gap) {
            m.x[i] = m.x[i + 1] - gap;
            m.vx[i] = Math.min(m.vx[i], m.vx[i + 1]);
          }
        }
      }
      for (let i = 0; i < n; i++) {
        // The new store's pieces each hang their own way, so a shift along the rod never swings them as one block.
        const gain = s.slideIn ? hookGain(i) : 1;
        const rate = s.slideIn ? hookRate(i) : 1;
        // The swing answers the rod's jolt like a real piece on a hook; a tap's kick lands once.
        m.vswing[i] += (k === 0 ? (s.kicks[i] ?? 0) : 0) - m.lastV[i] * 1.2 * gain * h;
        [m.swing[i], m.vswing[i]] = spring(m.swing[i], m.vswing[i], 0, 26 * rate * rate, 2.3 * rate, h);
        // Each new store piece also leans only so far, so even a hard shift never tilts them all to one angle.
        const limit = SWING_LIMIT * (s.slideIn ? gain / 1.4 : 1);
        if (Math.abs(m.swing[i]) > limit) {
          m.swing[i] = Math.sign(m.swing[i]) * limit;
          m.vswing[i] *= -0.25;
        }
        [m.tag[i], m.vtag[i]] = spring(m.tag[i], m.vtag[i], m.swing[i] * 0.6, 46, 3.4, h);
      }
    }
    for (let i = 0; i < n; i++) {
      s.kicks[i] = 0;
    }
  }
  s.x = m.x.slice(0, n);
  for (let i = 0; i < n; i++) {
    const slot = parts.slot[i];
    const swing = parts.swing[i];
    const turn = parts.turn[i];
    const tag = parts.tag[i];
    if (!slot || !swing || !turn) continue;
    const facing = Math.min(1, Math.max(0, 1 - m.turn[i] / restTurn(i)));
    slot.position.set(m.x[i], rodY, 0);
    slot.scale.setScalar(lay.scale * (1 + 0.05 * facing));
    swing.rotation.z = m.swing[i];
    turn.rotation.y = m.turn[i];
    turn.position.z = 0.22 * facing;
    if (tag) tag.rotation.z = m.tag[i] - m.swing[i] * 0.3;
  }
}
