import { Path, type Vector2 } from "three";

/**
 * The house curve of the women's side (v2/women/curves.tsx) as a line the 3D rail can cut its frames with: `w` by `h`,
 * its top left corner at `x0`, `y0`, the dip between the two humps `dip` deep and the lower corners rounded by `r`.
 */
export function sweetheart<T extends Path>(p: T, w: number, h: number, x0: number, y0: number, dip: number, r: number): T {
  const X = (u: number) => x0 + u * w;
  const s = dip * 2.1; // where the shoulders leave the sides
  p.moveTo(X(0), y0 - s);
  p.bezierCurveTo(X(0), y0 - s * 0.34, X(0.1), y0, X(0.25), y0);
  p.bezierCurveTo(X(0.38), y0, X(0.43), y0 - dip, X(0.5), y0 - dip);
  p.bezierCurveTo(X(0.57), y0 - dip, X(0.62), y0, X(0.75), y0);
  p.bezierCurveTo(X(0.9), y0, X(1), y0 - s * 0.34, X(1), y0 - s);
  p.lineTo(X(1), y0 - h + r);
  p.quadraticCurveTo(X(1), y0 - h, X(1) - r, y0 - h);
  p.lineTo(X(0) + r, y0 - h);
  p.quadraticCurveTo(X(0), y0 - h, X(0), y0 - h + r);
  p.lineTo(X(0), y0 - s);
  return p;
}

/** Points the same distance apart along the curve, one for each pearl. */
export function beads(gap: number, w: number, h: number, x0: number, y0: number, dip: number, r: number): Vector2[] {
  const p = sweetheart(new Path(), w, h, x0, y0, dip, r);
  const n = Math.round(p.getLength() / gap);
  return p.getSpacedPoints(n).slice(0, n);
}
