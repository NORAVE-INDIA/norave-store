/** How deep the house curve of ../curves.tsx is cut, in parts of the photo's height: its outer ends, their pull, and the dip in the middle. */
export const CUT = {
  curve: { end: 0.15, pull: 0.05, dip: 0.07 },
  tall: { end: 0.13, pull: 0.04, dip: 0.046 },
  wide: { end: 0.2, pull: 0.07, dip: 0.1 },
} as const;
export type Cut = keyof typeof CUT;

/** The curve's top edge on a photo of this size, as two threads that start at the dip, so pearls can be strung outwards from a bow. */
export function threads(cut: Cut, width: number, height: number): [string, string] {
  const { end, pull, dip } = CUT[cut];
  const half = (x: (part: number) => number) => {
    const at = (px: number, py: number) => `${+(x(px) * width).toFixed(1)},${+(py * height).toFixed(1)}`;
    return `M${at(0.5, dip)} C${at(0.43, dip)} ${at(0.38, 0)} ${at(0.25, 0)} C${at(0.1, 0)} ${at(0, pull)} ${at(0, end)}`;
  };
  return [half((p) => p), half((p) => 1 - p)];
}
