/**
 * Where the pieces hang on the trending rail, in scene units (one unit is one
 * piece wide at full size). Pure, so it is tested without a canvas.
 *
 * On a wide screen every piece hangs on one rod, turned a little sideways, and
 * the one facing you takes extra room. When the pieces would be too small to
 * see (a phone), the rail becomes a swipe strip centred on the active piece.
 */

/** A piece: the leather board around a 4:5 photo, hung from its top edge. */
export const PIECE_W = 1;
export const PHOTO_W = 0.86;
export const PHOTO_H = PHOTO_W * 1.25;
/** The strip under the photo where the piece's name is stamped (owner, 17 Dec 2026: the name below the rail was out of
 * sight while swiping, so it rides on the board). */
export const NAME_H = 0.12;
export const PIECE_H = PHOTO_H + 0.22 + NAME_H;
/** From the rod down to the eyelet at the top of the board. */
export const HOOK_LEN = 0.26;
/** How far a piece at rest is turned away, in radians, varied a little so the row looks hung by hand. */
export function restTurn(i: number): number {
  return -0.62 - ((i * 5 + 3) % 7) * 0.035;
}

/** Room a piece takes along the rod: narrow when turned away, full when it faces you. */
export function footprint(scale: number, facing: number): number {
  const e = Math.min(1, Math.max(0, facing));
  return scale * PIECE_W * (0.64 + 0.5 * e);
}

/** How wide a piece is when `count` of them share one rod, as a part of the stage's width. */
const shareOf = (count: number) => 0.92 / (count * 0.64 * PIECE_W + 0.5 * PIECE_W + (count - 1) * 0.06);
/** The part of the stage's height the pieces and their hooks may fill. */
const FILLS = 0.8;

/**
 * The stage's height on a computer, as a part of the window's width: just enough for `count` pieces on one rod. More
 * pieces are smaller, and a fixed height left a wide empty band under them (owner, 27 Dec 2026).
 */
export function stageHeight(count: number): number {
  return Math.min(0.4, (shareOf(Math.max(1, count)) * (HOOK_LEN + PIECE_H)) / FILLS);
}

/** Smallest piece on screen before the rail turns into a swipe strip. */
export const MIN_PIECE_PX = 118;

export type Layout = { scale: number; carousel: boolean };

/**
 * The size of the pieces for a scene `width` by `height` units shown at
 * `pxPerUnit` pixels per unit, holding `count` pieces.
 */
export function layout(count: number, width: number, height: number, pxPerUnit: number): Layout {
  const n = Math.max(1, count);
  const byHeight = (height * FILLS) / (HOOK_LEN + PIECE_H);
  const byWidth = width * shareOf(n);
  const scale = Math.min(1.8, byHeight, byWidth);
  if (scale * pxPerUnit >= MIN_PIECE_PX) return { scale, carousel: false };
  return { scale: Math.min(byHeight, (width * 0.52) / PIECE_W), carousel: true };
}

/**
 * Where each piece should hang, centred on x = 0. `active` is the piece facing
 * you (or null). In a swipe strip the active piece (or `centre`) sits in the
 * middle and the others follow on both sides.
 */
export function targets(count: number, { scale, carousel }: Layout, active: number | null, centre: number): number[] {
  const feet = Array.from({ length: count }, (_, i) => footprint(scale, i === active ? 1 : 0));
  const gap = scale * (carousel ? 0.12 : 0.06);
  const xs = new Array<number>(count).fill(0);
  if (count === 0) return xs;
  if (carousel) {
    const c = Math.min(count - 1, Math.max(0, active ?? centre));
    for (let i = c + 1; i < count; i++) xs[i] = xs[i - 1] + (feet[i - 1] + feet[i]) / 2 + gap;
    for (let i = c - 1; i >= 0; i--) xs[i] = xs[i + 1] - (feet[i + 1] + feet[i]) / 2 - gap;
    return xs;
  }
  const total = feet.reduce((a, b) => a + b, 0) + gap * (count - 1);
  let cursor = -total / 2;
  return feet.map((f) => {
    const x = cursor + f / 2;
    cursor += f + gap;
    return x;
  });
}

/** The piece nearest a point on the rod, or null when the point is between or past the pieces. */
export function nearest(x: number, xs: readonly number[], scale: number, active: number | null): number | null {
  let best: number | null = null;
  let distance = Infinity;
  xs.forEach((px, i) => {
    const half = footprint(scale, i === active ? 1 : 0) / 2 + 0.02;
    const d = Math.abs(x - px);
    if (d < half && d < distance) {
      best = i;
      distance = d;
    }
  });
  return best;
}
