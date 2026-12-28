import type { Look } from "@/lib/api/products";

/** A phone shows a wide photo as a tall 4:5 slice of itself, held on its focus point. */
const PHONE = 4 / 5;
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

export const isWide = (look: Pick<Look, "image">) => look.image.width > look.image.height;

/**
 * On a phone the close photo lies over the big one's lower corner. It goes on the left when a piece is pinned low on the
 * right, the boots as a rule, so no pearl is under it.
 */
export function closeOnLeft(pins: { x: number; y: number }[]): boolean {
  const low = pins.filter((p) => p.y > 0.74);
  return low.some((p) => p.x > 0.5) && !low.some((p) => p.x <= 0.5);
}
