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

const COOL = ["#cfe4ff", "#a9c8ff"];

/** One light out of focus: where it hangs, its size, colour, strength, the softness of its edge and its own beat. */
export type Light = { at: [number, number, number]; size: number; colour: string; strength: number; soft: number; beat: number };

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

/** The trees far behind the glass, the street lamps between them and a few near the lens. Quiet keeps every second one. */
export function lightsFor(look: SeasonLook, phone: boolean, quiet: boolean): Light[] {
  const next = seeded(20261231);
  const { street, spark, sparks } = LIGHTS[look];
  const beat = seeded(1);
  const pick = (from: readonly string[]) => (from.length === 1 ? from[0] : from[Math.floor(next() * from.length)]);
  const out: Light[] = [];
  const add = (at: Light["at"], size: number, colour: string, strength: number, soft: number) => out.push({ at, size, colour, strength, soft, beat: beat() * 6.283 });

  const tree = (x: number, y: number, z: number, height: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const down = next() ** 0.72; // fuller towards the foot, as a tree is
      const px = x + (next() * 2 - 1) * down * height * 0.36;
      const big = next();
      add([px, y + (1 - down) * height, z + (next() - 0.5) * 1.6], 0.035 + big ** 3 * 0.12, pick(next() < sparks ? spark : street), 0.22 + next() * 0.6, 0.16 + next() * 0.2);
    }
  };
  if (phone) {
    tree(-1.9, 0, -7, 4.6, 170);
    tree(2.4, 0.1, -9, 5.4, 190);
  } else {
    tree(0.35, -0.7, -9, 4.3, 170);
    tree(5.6, -0.8, -7.5, 5.2, 230);
    tree(3.1, -0.3, -13, 5, 120);
  }
  for (let i = 0; i < 26; i++) {
    const x = phone ? (next() * 2 - 1) * 3.2 : -1.5 + next() * 9.5;
    const far = -8 - next() * 8;
    add([x, -0.6 + next() * 1.1, far], 0.18 + next() * 0.32, pick(next() < 0.2 ? COOL : street), 0.05 + next() * 0.13, 0.1 + next() * 0.12);
  }
  for (let i = 0; i < 5; i++) {
    add([phone ? (next() * 2 - 1) * 1.2 : 0.3 + next() * 2.2, 0.9 + next() * 0.9, 1.6 + next()], 0.13 + next() * 0.12, pick(street), 0.07 + next() * 0.05, 0.1);
  }
  return quiet ? out.filter((_, i) => i % 2 === 0) : out;
}

/** What the window draws with, best first. Each step down is for good: a phone that struggled once stays easy. */
export type Quality = "full" | "soft" | "plain" | "still";
const STEPS: Quality[] = ["full", "soft", "plain", "still"];

/** Slower than this for a second and the window steps down. An iPhone saving battery draws every 33 ms on purpose. */
const SLOW_MS = 40;
/** A longer gap is a hidden tab or a busy page, not a slow phone. */
const GAP_MS = 250;

/** Watches how long the frames take: hand it each one, and it answers with the next step down when they are too slow. */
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
    return slow && step < STEPS.length - 1 ? STEPS[++step] : null;
  };
}
