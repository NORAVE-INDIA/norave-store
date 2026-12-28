import type { Look } from "@/lib/api/products";

/**
 * A phone shows a wide photo as a 6:5 slice of itself, held on its focus point. A taller slice asks for more rows than
 * the photo has, and it looked soft on a sharp screen (owner, 28 Dec 2026).
 */
const PHONE = 6 / 5;
/** A pearl nearer the slice's edge than this would sit on the cut, so it is left out there. */
const EDGE = 0.05;

/**
 * Where a pin at `x` of the whole photo (0 to 1) falls across that slice, or null when the slice leaves it out. The
 * photo keeps its full height, so a pin's place down the photo never changes. `focus` is the photo's object-position.
 */
export function pinOnPhone(x: number, photo: { width: number; height: number }, focus: string): number | null {
  const shown = PHONE / (photo.width / photo.height);
  if (shown >= 1) return x;
  const from = (Number.parseFloat(focus) / 100) * (1 - shown);
  const at = (x - from) / shown;
  return at < EDGE || at > 1 - EDGE ? null : at;
}

/** Wide enough to run across the page. A photo closer to square (5:4) would be taller than a computer's screen there, so it stands beside its words. */
export const isWide = (look: Pick<Look, "image">) => look.image.width > look.image.height * 1.3;

/**
 * On a phone the close photo lies over the big one's lower corner. It goes on the left when a piece is pinned low on the
 * right, the boots as a rule, so no pearl is under it.
 */
export function closeOnLeft(pins: { x: number; y: number }[]): boolean {
  const low = pins.filter((p) => p.y > 0.74);
  return low.some((p) => p.x > 0.5) && !low.some((p) => p.x <= 0.5);
}
