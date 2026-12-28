import type { SeasonLook } from "@/lib/season";

/**
 * The strands of pearls her opening wears in season, apart from their drawing so they can be tested: where every bow,
 * strand and jewel hangs, and how a string of pearls moves. All sizes are in the page's own pixels.
 */

export type Jewel = "lamp" | "drop" | "glass" | "star";
export type Bow = { x: number; y: number; width: number; ribbon: "blush" | "turquoise"; tilt: number };
/** What the end of a strand is tied to: a bow (a little to one side of its knot), a pearl of a strand before it (0 to 1 along it), or a plain point out of sight. */
export type Hook = { bow: number; aside?: number } | { strand: number; along: number } | { x: number; y: number };
export type StrandPlan = {
  from: Hook;
  /** The other end, or nothing for a strand that hangs free. */
  to?: Hook;
  length: number;
  /** The radius of the pearls at the ends and in the middle. */
  small: number;
  large: number;
  /** What hangs from its free end. */
  jewel?: Jewel;
  /** How wide the jewel is. */
  size?: number;
  /** Behind the others, small and out of focus. */
  far?: boolean;
};
export type Plan = { bows: Bow[]; strands: StrandPlan[] };

/** How long a string is that hangs this far down between two points this far apart. */
export const swag = (span: number, sag: number) => span * (1 + (8 / 3) * (sag / span) ** 2);

/** The radii of a string of pearls of this length: small at the clasp, larger in the middle, as a real one is strung. */
export function graded(length: number, small: number, large: number): number[] {
  const out: number[] = [];
  let at = 0;
  while (at < length) {
    const r = small + (large - small) * Math.sin(Math.PI * Math.min(1, (at + small) / length)) ** 0.8;
    out.push(r);
    at += r * 2;
  }
  return out.map((r) => (r * length) / at);
}

/** What ends a strand, in turn: a star at Christmas, cut glass for the New Year, and a lamp every other time. */
const ENDS: Record<SeasonLook, readonly Jewel[]> = {
  christmas: ["lamp", "star", "drop", "lamp", "glass", "lamp", "drop"],
  new_year: ["lamp", "glass", "drop", "lamp", "star", "lamp", "glass"],
};
const WIDE: Record<Jewel, number> = { lamp: 23, drop: 21, glass: 14, star: 29 };

/**
 * Where everything hangs. `centred` is a phone, or an opening without the hat: a bow in each corner with long strands
 * down both sides, so the hat and the words stand in a frame of pearls. Otherwise the hat stands on the right between
 * two bows, and over the words the strands stay short.
 */
export function plan(width: number, height: number, look: SeasonLook, centred: boolean): Plan {
  const phone = width < 640;
  const u = phone ? 0.82 : Math.min(1.25, Math.max(0.85, width / 1280));
  const [small, large] = phone ? [2.1, 3.9] : [2.5 * u, 5.1 * u];
  const strands: StrandPlan[] = [];
  let turn = 0;
  const end = (): Pick<StrandPlan, "jewel" | "size"> => {
    const jewel = ENDS[look][turn++ % ENDS[look].length];
    return { jewel, size: WIDE[jewel] * u };
  };
  const hang = (from: Hook, length: number) => strands.push({ from, length, small: small * 0.8, large: small * 1.35, ...end() });
  /** Strands hanging free from one bow, side by side, their pearls growing towards the jewel. */
  const fall = (bow: number, lengths: number[]) => lengths.forEach((l, i) => hang({ bow, aside: (i - (lengths.length - 1) / 2) * (phone ? 9 : 13 * u) }, l));
  const between = (a: Hook, b: Hook, span: number, sag: number, scale = 1) => strands.push({ from: a, to: b, length: swag(span, sag), small: small * scale, large: large * scale }) - 1;

  // The strand far behind, drawn first.
  const far = (a: number, b: number, sag: number) =>
    strands.push({ from: { x: a * width, y: -14 }, to: { x: b * width, y: -14 }, length: swag((b - a) * width, sag * u), small: small * 0.85, large: small * 1.2, far: true });
  if (phone) {
    far(-0.1, 0.56, 64);
    far(0.5, 1.12, 82);
  } else {
    far(-0.05, 0.24, 78);
    far(0.24, 0.66, 104);
    far(0.66, 1.06, 126);
  }

  if (centred) {
    const bow = phone ? 62 : 96 * u;
    const inset = phone ? 32 : width * 0.09;
    const bows: Bow[] = [
      { x: inset, y: bow * 0.36, width: bow, ribbon: "turquoise", tilt: -0.1 },
      { x: width - inset, y: bow * 0.36, width: bow, ribbon: "blush", tilt: 0.12 },
    ];
    const [left, right]: Hook[] = [{ bow: 0 }, { bow: 1 }];
    const span = width - inset * 2;
    const deep = phone ? 1 : 1.5;
    between(left, right, span, 30 * deep, 0.8);
    const low = between(left, right, span, 56 * deep);
    const tall = Math.min(height * 0.62, phone ? 340 : 460);
    fall(0, [0.66, 1, 0.4].map((k) => tall * k));
    fall(1, [0.5, 1.04, 0.8].map((k) => tall * k));
    if (!phone) for (const along of [0.26, 0.5, 0.74]) hang({ strand: low, along }, 22 * u);
    return { bows, strands };
  }

  const bow = 92 * u;
  const y = bow * 0.34;
  const bows: Bow[] = [
    { x: 50 * u, y, width: bow * 0.86, ribbon: "turquoise", tilt: -0.12 },
    // Just past the words' column, whatever words Mission Control gives it, so no strand hangs through a headline.
    { x: width * 0.52, y, width: bow, ribbon: "blush", tilt: 0.05 },
    { x: width - 58 * u, y, width: bow * 0.92, ribbon: "turquoise", tilt: 0.14 },
  ];
  const [left, middle, right]: Hook[] = [{ bow: 0 }, { bow: 1 }, { bow: 2 }];
  const words = bows[1].x - bows[0].x;
  const hat = bows[2].x - bows[1].x;
  between(left, middle, words, 40 * u, 0.8);
  const overWords = between(left, middle, words, 72 * u);
  between(middle, right, hat, 52 * u, 0.8);
  const overHat = between(middle, right, hat, 96 * u);
  fall(0, [44 * u, 76 * u]);
  const tall = Math.min(height * 0.52, 340 * u);
  fall(1, [0.8, 0.56, 0.3].map((k) => tall * k));
  fall(2, [0.28, 0.46, 0.68].map((k) => tall * k));
  for (const along of [0.3, 0.7]) hang({ strand: overWords, along }, 16 * u);
  for (const along of [0.22, 0.5, 0.78]) hang({ strand: overHat, along }, 20 * u);
  return { bows, strands };
}

/** Many small steps with a little tightening each, or a long string stretches like elastic. */
export const STEP = 1 / 240;
export type Pearl = { x: number; y: number; px: number; py: number; r: number };
export type Strand = { plan: StrandPlan; pearls: Pearl[]; seed: number };
/** What moves the strands: the page's pointer and scrolling, and how far the bows still have to come down (0 is in place). */
export type Push = { time: number; x: number; y: number; vx: number; vy: number; scroll: number; lift: (x: number) => number };
export const NO_PUSH: Push = { time: 0, x: -9999, y: 0, vx: 0, vy: 0, scroll: 0, lift: () => 0 };

const GRAVITY = 1400;
/** How much of its own speed a pearl keeps each step, so a strand comes to rest within a second or so. */
const KEEP = 0.9932;
const TIGHTEN = 5;
/** Each tightening goes a little past what it needs, which settles a long string far sooner. Much more and it flies apart. */
const PAST = 1.6;
const REACH = 130;

function place(hook: Hook, bows: Bow[], strands: Strand[], lift: Push["lift"]): [number, number] {
  if ("bow" in hook) {
    const { x, y } = bows[hook.bow];
    return [x + (hook.aside ?? 0), y - lift(x)];
  }
  if ("x" in hook) return [hook.x, hook.y - lift(hook.x)];
  const { pearls } = strands[hook.strand];
  const p = pearls[Math.round(hook.along * (pearls.length - 1))];
  return [p.x, p.y];
}

/** The strands as they hang before anything has moved them, or already on their way down at `speed` pixels a second. */
export function hangAll({ bows, strands: plans }: Plan, lift: Push["lift"] = NO_PUSH.lift, speed: (x: number) => number = () => 0): Strand[] {
  const out: Strand[] = [];
  plans.forEach((p, i) => {
    const radii = graded(p.length, p.small, p.large);
    const [ax, ay] = place(p.from, bows, out, lift);
    const [bx, by] = p.to ? place(p.to, bows, out, lift) : [ax, ay + p.length];
    const sag = p.to ? Math.sqrt(Math.max(0, (p.length / Math.hypot(bx - ax, by - ay) - 1) * 0.375)) * (bx - ax) : 0;
    const pearls = radii.map((r, k) => {
      const t = k / Math.max(1, radii.length - 1);
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t + sag * 4 * t * (1 - t);
      return { x, y, px: x, py: y - speed(x) * STEP, r };
    });
    out.push({ plan: p, pearls, seed: i * 1.7 });
  });
  return out;
}

/** Moves every strand on by one step: gravity, a breath of air, the pointer going past and the page being scrolled. */
export function step(strands: Strand[], bows: Bow[], push: Push): void {
  const dt2 = STEP * STEP;
  for (const s of strands) {
    const { pearls, plan: p } = s;
    const last = pearls.length - 1;
    const [hx, hy] = place(p.from, bows, strands, push.lift);
    // The air slows a pearl's own swing only, never the way down it makes with what it hangs from.
    const cx = (hx - pearls[0].x) * (1 - KEEP);
    const cy = (hy - pearls[0].y) * (1 - KEEP);
    for (let i = 0; i <= last; i++) {
      const b = pearls[i];
      let ax = 24 * Math.sin(push.time * 0.6 + b.x * 0.004 + s.seed) + 12 * Math.sin(push.time * 1.37 + s.seed * 2);
      let ay = GRAVITY + push.scroll;
      const near = (b.x - push.x) ** 2 + (b.y - push.y) ** 2;
      if (near < REACH * REACH) {
        const f = (1 - Math.sqrt(near) / REACH) ** 2;
        ax += push.vx * f;
        ay += push.vy * f * 0.5;
      }
      const x = b.x + (b.x - b.px) * KEEP + cx + ax * dt2;
      const y = b.y + (b.y - b.py) * KEEP + cy + ay * dt2;
      b.px = b.x;
      b.py = b.y;
      b.x = x;
      b.y = y;
    }
    const to = p.to && place(p.to, bows, strands, push.lift);
    for (let k = 0; k < TIGHTEN; k++) {
      pearls[0].x = hx;
      pearls[0].y = hy;
      if (to) [pearls[last].x, pearls[last].y] = to;
      // Every other time from the far end, so a long string is as tight at its middle as at its ends.
      for (let n = 0; n < last; n++) {
        const i = k % 2 ? last - 1 - n : n;
        const a = pearls[i];
        const b = pearls[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const far = Math.sqrt(dx * dx + dy * dy) || 1; // Math.hypot is many times slower, and this runs most
        const off = (far - a.r - b.r) / far;
        // A tied pearl stays where it is, and the pearl a jewel hangs from is heavy.
        const wa = i === 0 ? 0 : 1;
        const wb = i + 1 === last ? (to ? 0 : p.jewel ? 0.2 : 1) : 1;
        if (wa + wb === 0) continue;
        const share = (PAST * off) / (wa + wb);
        a.x += dx * share * wa;
        a.y += dy * share * wa;
        b.x -= dx * share * wb;
        b.y -= dy * share * wb;
      }
    }
  }
}

/** The way a free strand's end points, for the jewel that hangs on it: 0 is straight down. */
export function lean({ pearls }: Strand): number {
  const b = pearls[pearls.length - 1];
  const a = pearls[Math.max(0, pearls.length - 4)];
  return b === a ? 0 : Math.atan2(a.x - b.x, b.y - a.y);
}
