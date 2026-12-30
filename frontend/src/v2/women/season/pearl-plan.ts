import type { SeasonLook } from "@/lib/season";

/**
 * Where every bow, strand and jewel of her opening hangs in season, apart from how they move (strand.ts) and their
 * drawing (pearl-paint.ts). All sizes are in the page's own pixels.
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
