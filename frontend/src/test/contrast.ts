type RGB = [number, number, number];

/** "#rrggbb" or "rgb(r g b / a)" as its three channels and how solid it is. */
function read(colour: string): [RGB, number] {
  if (colour.startsWith("#")) return [[1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) as RGB, 1];
  const [r, g, b, a = 1] = [...colour.matchAll(/[\d.]+/g)].map((m) => Number(m[0]));
  return [[r, g, b], a];
}

/** A see-through colour laid over a solid one, as "#rrggbb". */
export function over(top: string, under: string): string {
  const [t, a] = read(top);
  const [u] = read(under);
  return `#${t.map((c, i) => Math.round(c * a + u[i] * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
}

/** WCAG 2 contrast ratio of two solid colours. */
export function contrast(a: string, b: string): number {
  const lum = (colour: string) => {
    const [r, g, bl] = read(colour)[0].map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
