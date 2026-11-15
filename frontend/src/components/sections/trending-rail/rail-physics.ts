import type { Group } from "three";

import { restTurn, targets, type Layout } from "./rail-layout";

/**
 * The springs of the trending rail: pieces slide along the rod to their place,
 * turn to face you, and swing on their hooks when the rod is jolted. Plain
 * functions over plain objects, run once a frame by the scene.
 */

const SWING_LIMIT = 0.21;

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
  // Written by the scene.
  x: number[];
  layout: Layout;
  viewW: number;
  clock: number;
};

export function newRailState(): RailState {
  return { active: null, centre: 0, drag: -1, dragX: 0, swipe: 0, free: 0, kicks: [], still: false, x: [], layout: { scale: 1, carousel: false }, viewW: 1, clock: 0 };
}

/** Each piece's moving parts in the scene. */
export type PieceParts = { slot: (Group | null)[]; swing: (Group | null)[]; turn: (Group | null)[]; tag: (Group | null)[] };

export function newParts(): PieceParts {
  return { slot: [], swing: [], turn: [], tag: [] };
}

export function register(parts: PieceParts, kind: keyof PieceParts, index: number, g: Group | null) {
  parts[kind][index] = g;
}

type Motion = { x: number[]; vx: number[]; turn: number[]; vturn: number[]; swing: number[]; vswing: number[]; tag: number[]; vtag: number[]; lastX: number[]; lastV: number[] };

export function newMotion(): Motion {
  return { x: [], vx: [], turn: [], vturn: [], swing: [], vswing: [], tag: [], vtag: [], lastX: [], lastV: [] };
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
  for (let i = 0; i < n; i++) {
    if (m.x[i] !== undefined) continue;
    m.x[i] = m.lastX[i] = tx[i];
    m.vx[i] = m.vturn[i] = m.swing[i] = m.vswing[i] = m.tag[i] = m.vtag[i] = m.lastV[i] = 0;
    m.turn[i] = restTurn(i);
  }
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
        } else {
          const gliding = s.clock < s.free;
          [m.x[i], m.vx[i]] = spring(m.x[i], m.vx[i], tx[i], gliding ? 0 : 130, gliding ? 3.2 : 19.6, h);
        }
        [m.turn[i], m.vturn[i]] = spring(m.turn[i], m.vturn[i], turnTo(i), 150, 19, h);
        // The hook's sideways acceleration, smoothed, is what swings the piece.
        const acc = Math.max(-40, Math.min(40, (m.vx[i] - before) / h));
        m.lastV[i] += (acc - m.lastV[i]) * Math.min(1, h * 24);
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
        // The swing answers the rod's jolt like a real piece on a hook; a tap's kick lands once.
        m.vswing[i] += (k === 0 ? (s.kicks[i] ?? 0) : 0) - m.lastV[i] * 1.2 * h;
        [m.swing[i], m.vswing[i]] = spring(m.swing[i], m.vswing[i], 0, 26, 2.3, h);
        if (Math.abs(m.swing[i]) > SWING_LIMIT) {
          m.swing[i] = Math.sign(m.swing[i]) * SWING_LIMIT;
          m.vswing[i] *= -0.25;
        }
        [m.tag[i], m.vtag[i]] = spring(m.tag[i], m.vtag[i], m.swing[i] * 0.6, 46, 3.4, h);
      }
    }
    for (let i = 0; i < n; i++) {
      m.lastX[i] = m.x[i];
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
