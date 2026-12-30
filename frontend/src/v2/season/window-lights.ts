import type { SeasonLook } from "@/lib/season";

/**
 * The lights of the season's window (W3, FESTIVE-WINDOW-PLAN.md section 3), apart from the drawing so they can be
 * tested. Gold is only ever light here, never a colour for words or buttons.
 */

export const LIGHTS = {
  christmas: {
    street: ["#ffb15c", "#ffc46b", "#ff9d45", "#ffd08a"],
    /** a few among the tree lights, and how many */
    spark: ["#ff4a36"],
    sparks: 0.07,
    sky: "#1d3a63",
    glow: "#8a4218",
    moon: 1.5,
  },
  new_year: {
    street: ["#ffe2b8", "#ffd9a0", "#fff0d6"],
    spark: ["#cfe4ff", "#a9c8ff"],
    sparks: 0.24,
    sky: "#1a2f5c",
    glow: "#7a5626",
    moon: 1.9,
  },
} as const satisfies Record<SeasonLook, object>;

/** The same window by day: light cannot glow on paper, so the sun comes in and gold leaf falls through it. */
export const DAY = {
  christmas: { sky: "#dde6ec", glow: "#f3cf98" },
  new_year: { sky: "#d6e0ee", glow: "#efdcb0" },
} as const satisfies Record<SeasonLook, { sky: string; glow: string }>;

/** The gold leaf that falls in the window, day and night, the most common colour first. */
export const LEAF = {
  christmas: ["#e0a032", "#edbd5c", "#c98824", "#b3261e"],
  new_year: ["#dfb354", "#ecd08c", "#c89a40", "#c3cedd"],
} as const satisfies Record<SeasonLook, readonly string[]>;

/** What one spray of fir is painted with: dark where it leaves the branch, light at the tips, a touch of frost on the very ends. */
export type Needle = { root: string; mid: string; tip: string; frost: string; stem: string };

type GarlandPaint = { sleeve: string; needle: Needle; tints: readonly string[]; /** the glass balls, one after another */ glass: readonly string[]; brass: string; warm: string; gilt: number };

/**
 * The garland on the trending rail (W4, made again in W5): the dark sleeve that hides the rod under it, the fir at
 * Christmas and the same sprays gilded for the New Year, the small differences between one spray and the next, the
 * colours of glass set in it, the brass of the star, and the light its lamps throw on what is next to them. Its lamps
 * are the window's own.
 */
export const GARLAND = {
  christmas: {
    sleeve: "#0c1f15",
    needle: { root: "#0b2416", mid: "#1d4c32", tip: "#3f7d57", frost: "#8fbd9c", stem: "#33261a" },
    tints: ["#ffffff", "#e4ffe8", "#fff4d6", "#dcefff"],
    glass: ["#8a100d", "#c9983a"],
    brass: "#d6ae58",
    warm: "#ffc46b",
    gilt: 0,
  },
  new_year: {
    sleeve: "#3a2c12",
    needle: { root: "#5a4418", mid: "#a8863f", tip: "#dcc078", frost: "#fff1cf", stem: "#6b5326" },
    tints: ["#ffffff", "#fff3d9", "#f3e3c2", "#e9eefa"],
    glass: ["#d8b560", "#cfd8e6"],
    brass: "#e2c27a",
    warm: "#ffe2b8",
    gilt: 0.75,
  },
} as const satisfies Record<SeasonLook, GarlandPaint>;

/** Hers: the same fir under frost, with blush and turquoise glass and pearls in it; champagne for the New Year. */
export const HER_GARLAND = {
  christmas: {
    sleeve: "#7d9390",
    needle: { root: "#5d807e", mid: "#a5c3bf", tip: "#e4efec", frost: "#ffffff", stem: "#8f7f7c" },
    tints: ["#ffffff", "#ffe6ed", "#e2f6fa", "#fff6ee"],
    glass: ["#d9668c", "#fff1ec", "#1597ab"],
    brass: "#e6c795",
    warm: "#ffc796",
    gilt: 0,
  },
  new_year: {
    sleeve: "#a08674",
    needle: { root: "#a2826e", mid: "#dcc4b2", tip: "#f8ebe0", frost: "#ffffff", stem: "#9c8474" },
    tints: ["#ffffff", "#ffeae6", "#fff4e4", "#eaf6fa"],
    glass: ["#f0c3c4", "#fff1ec", "#a9dbe2"],
    brass: "#e8cda0",
    warm: "#ffe0c8",
    gilt: 0.3,
  },
} as const satisfies Record<SeasonLook, GarlandPaint>;

const COOL = ["#cfe4ff", "#a9c8ff"];

/**
 * One light out of focus, coming down through the window: where it hangs (across, how far down it starts from 0 to 1,
 * and how far away), its size, colour, strength, the softness of its edge, its own beat and how fast it falls.
 */
export type Light = { at: [number, number, number]; size: number; colour: string; strength: number; soft: number; beat: number; fall: number };

/** The same numbers in the same order every time, so the still picture and the 3D show the same lights. */
export function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far across the picture a light stands, in half heights of it, for a camera this far back: 0 is the middle. */
export const across = (l: Light, eye: number) => l.at[0] / ((eye - l.at[2]) * 0.268);

/**
 * The lights of the night window (owner, 26 Dec 2026): soft glares that come down like the gold leaf, small ones far
 * behind the hat and a few large ones near the lens. No light stands still, and on a computer none comes down over the
 * words. Quiet keeps every second one.
 */
export function lightsFor(look: SeasonLook, phone: boolean, quiet: boolean): Light[] {
  const next = seeded(20261231);
  const { street, spark, sparks } = LIGHTS[look];
  const pick = (from: readonly string[]) => (from.length === 1 ? from[0] : from[Math.floor(next() * from.length)]);
  const eye = phone ? 6.6 : 5.6;
  // Across the picture in half heights: a phone shows about one to either side, a wide screen three to the right.
  const [from, to] = phone ? [-1.1, 1.1] : [0.02, 2.9];
  const out: Light[] = [];
  const add = (z: number, size: number, colour: string, strength: number, soft: number, fall: number) =>
    out.push({ at: [(from + next() * (to - from)) * (eye - z) * 0.268, next(), z], size, colour, strength, soft, beat: next() * 6.283, fall });

  for (let i = 0; i < (phone ? 22 : 44); i++) {
    const big = next() ** 2.2;
    add(-5 - next() * 9, 0.07 + big * 0.36, pick(next() < sparks ? spark : next() < 0.14 ? COOL : street), 0.36 - big * 0.22 + next() * 0.12, 0.12 + next() * 0.2, 0.018 + next() * 0.03);
  }
  for (let i = 0; i < (phone ? 4 : 7); i++) add(1.5 + next() * 1.1, 0.1 + next() * 0.14, pick(street), 0.07 + next() * 0.06, 0.1, 0.03 + next() * 0.03);
  return quiet ? out.filter((_, i) => i % 2 === 0) : out;
}

/** What the window draws with, best first. What a step down took away stays away: a phone that struggled once stays easy. */
export type Quality = "full" | "soft" | "plain" | "still";
const STEPS: Quality[] = ["full", "soft", "plain", "still"];

/** Slower than this for a second and the window steps down. An iPhone saving battery draws every 33 ms on purpose. */
const SLOW_MS = 40;
/** A longer gap is a hidden tab or a busy page, not a slow phone. */
const GAP_MS = 250;

/** Watches how long the frames take: hand it each one, and it answers with the next step down when they are too slow. A good second starts the count over, so a computer that was only busy for a moment never ends at the still picture. */
export function qualityWatch() {
  let step = 0;
  let spent = 0;
  let frames = 0;
  return (ms: number): Quality | null => {
    if (ms > GAP_MS) return null;
    spent += ms;
    frames++;
    if (spent < 1000) return null;
    const slow = spent / frames > SLOW_MS;
    spent = frames = 0;
    if (!slow) step = 0;
    return slow && step < STEPS.length - 1 ? STEPS[++step] : null;
  };
}
