/** The wash's own size: it is only ever seen stretched and soft. */
export const W = 32;
export const H = 40;

/** How bright the wash may be so every word on the page (the red ones are the dimmest by night, the green by day) keeps 4.5 to 1 on it, in relative luminance: at most by night, at least by day. */
export const NIGHT = 0.022;
export const DAY = 0.86;

const linear = Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const back = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v: number, top: number) => Math.min(top, Math.max(0, v));

/** Each pixel becomes the mean of its row or column neighbours; the edge stands in for what lies past it. */
function soften(px: Float32Array, count: number, along: number, lines: number, across: number, reach: number) {
  const was = px.slice();
  for (let l = 0; l < lines; l++)
    for (let i = 0; i < count; i++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -reach; k <= reach; k++) sum += was[(l * across + clamp(i + k, count - 1) * along) * 3 + c];
        px[(l * across + i * along) * 3 + c] = sum / (2 * reach + 1);
      }
}

/**
 * A photo's pixels as the colours of the page behind it: out of focus, and held to a brightness the
 * words can stand on. By night they are a little richer and bright ones sink, so a white photo is a faint light; by day every colour is lifted
 * to a quiet tint, and what has no colour of its own (black, grey) leaves the page as it is.
 */
export function washed(rgba: Uint8ClampedArray, dark: boolean): Uint8ClampedArray {
  const px = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = linear[rgba[i * 4 + c]];
  for (let pass = 0; pass < 3; pass++) {
    soften(px, W, 1, H, W, 7);
    soften(px, H, W, W, 1, 9);
  }
  // By night a dark photo is turned up first, so its colour still reaches the far side of the page.
  let mean = 0;
  for (let i = 0; i < W * H; i++) mean += (0.2126 * px[i * 3] + 0.7152 * px[i * 3 + 1] + 0.0722 * px[i * 3 + 2]) / (W * H);
  const gain = clamp((2 * NIGHT) / Math.max(mean, 1e-4), 4);
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < W * H; i++) {
    let [r, g, b] = px.subarray(i * 3, i * 3 + 3);
    const lit = () => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const each = (f: (v: number) => number) => ([r, g, b] = [f(r), f(g), f(b)]);
    const grey = lit();
    const top = Math.max(r, g, b, 1e-4);
    const colour = (top - Math.min(r, g, b)) / top;
    let alpha = 1;
    if (dark) {
      // A quiet green is made richer than a strong red, which would turn to rust.
      each((v) => clamp(grey + (v - grey) * (1 + 1.5 * (1 - colour)), 1) * Math.max(1, gain));
      const l = lit();
      if (l > NIGHT) each((v) => (v * NIGHT) / l);
      alpha = Math.min(1, 0.5 + colour);
    } else {
      each((v) => v / top);
      const l = lit();
      if (l < DAY) each((v) => v + ((1 - v) * (DAY - l)) / (1 - l));
      alpha = Math.min(0.75, colour) * Math.min(1, top * 12);
    }
    out.set([back(r), back(g), back(b), 255 * alpha], i * 4);
  }
  return out;
}
