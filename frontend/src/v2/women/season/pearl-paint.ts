import type { SeasonLook } from "@/lib/season";
import type { ResolvedTheme } from "@/lib/theme/theme";

import type { Bow, Jewel } from "./pearl-plan";
import type { Strand } from "./strand";

/**
 * Draws her strands: real pearls, bows and jewels cut from photographs, darker or lighter by the lamps next to them.
 * Everything is prepared once for the theme, so a frame only lays small pictures down.
 */

/** The picture's own pieces: x, y, width and height in public/brand/women/jewels.webp, each hanging from the ring at its top. */
const CELLS = { pearl: [4, 4, 97, 100], lamp: [105, 4, 123, 168], out: [232, 4, 124, 168], drop: [360, 4, 130, 228], glass: [494, 4, 85, 236], star: [583, 4, 167, 190] } as const;

/** Her lights: the lamps' glow and the soft lights that come down, for each look. */
const GLOW: Record<SeasonLook, { lamp: string; soft: readonly string[] }> = {
  christmas: { lamp: "255, 196, 122", soft: ["255, 178, 205", "132, 224, 230", "255, 208, 148"] },
  new_year: { lamp: "255, 230, 196", soft: ["255, 236, 210", "255, 200, 220", "190, 236, 242"] },
};
/** How a pearl looks in the shade: the wall's own dusk laid over it, less of it at each step towards the light. */
const SHADE: Record<ResolvedTheme, { colour: string; steps: readonly number[] }> = {
  dark: { colour: "26, 14, 48", steps: [0.66, 0.52, 0.38, 0.24, 0.1, 0] },
  light: { colour: "120, 74, 116", steps: [0.3, 0.23, 0.16, 0.09, 0.03, 0] },
};

type Sheet = HTMLCanvasElement;
const sheet = (w: number, h: number): [Sheet, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const pen = c.getContext("2d")!;
  pen.imageSmoothingQuality = "high";
  return [c, pen];
};

const load = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const i = new Image();
    i.onload = () => done(i);
    i.onerror = fail;
    i.src = src;
  });
export type Pictures = { jewels: HTMLImageElement; blush: HTMLImageElement; turquoise: HTMLImageElement };
export async function pictures(): Promise<Pictures> {
  const [jewels, blush, turquoise] = await Promise.all(["jewels", "bow-blush", "bow-turquoise"].map((n) => load(`/brand/women/${n}.webp`)));
  return { jewels, blush, turquoise };
}

/** One piece at the size it is drawn, in every step from shade to light. */
function shades(img: CanvasImageSource, from: readonly number[], w: number, h: number, theme: ResolvedTheme): Sheet[] {
  const { colour, steps } = SHADE[theme];
  return steps.map((dark) => {
    const [c, pen] = sheet(w, h);
    pen.drawImage(img, from[0], from[1], from[2], from[3], 0, 0, c.width, c.height);
    pen.globalCompositeOperation = "source-atop";
    pen.fillStyle = `rgba(${colour}, ${dark})`;
    pen.fillRect(0, 0, c.width, c.height);
    return c;
  });
}
/** A round light, gone at its edge. `hard` is how far out it stays full. */
function round(size: number, colour: string, hard = 0): Sheet {
  const [c, pen] = sheet(size, size);
  const g = pen.createRadialGradient(size / 2, size / 2, (size / 2) * hard, size / 2, size / 2, size / 2);
  g.addColorStop(0, `rgba(${colour}, 1)`);
  g.addColorStop(0.45, `rgba(${colour}, ${hard ? 0.55 : 0.3})`);
  g.addColorStop(1, `rgba(${colour}, 0)`);
  pen.fillStyle = g;
  pen.fillRect(0, 0, size, size);
  return c;
}

/** A light or a pearl adrift: where it is across and down the opening (0 to 1), how large, how strong, how fast it falls, and its place in the sway. */
export type Mote = { x: number; y: number; size: number; strength: number; fall: number; beat: number; hue: number };
/** What a frame shows. `lit` is each lamp's light (0 out, 1 on), `sheen` how far the glint has run along the strands, `turn` how much of the coming look's light there is. */
export type Frame = { strands: Strand[]; bows: (Bow & { swing: number })[]; lit: number[]; sheen: number; time: number; soft: Mote[]; dust: Mote[] };

export type Painter = ReturnType<typeof painter>;

export function painter(pics: Pictures, theme: ResolvedTheme, look: SeasonLook, ratio: number, largest: number) {
  const night = theme === "dark";
  const px = Math.ceil(largest * 2 * ratio * 1.1);
  const pearls = shades(pics.jewels, CELLS.pearl, px, px * (100 / 97), theme);
  const last = pearls.length - 1;
  const jewels = Object.fromEntries((["lamp", "out", "drop", "glass", "star"] as const).map((k) => [k, shades(pics.jewels, CELLS[k], 34 * ratio * 1.2, ((34 * CELLS[k][3]) / CELLS[k][2]) * ratio * 1.2, theme)])) as Record<Jewel | "out", Sheet[]>;
  const bows = { blush: shades(pics.blush, [0, 0, 325, 312], 325, 312, theme), turquoise: shades(pics.turquoise, [0, 0, 325, 312], 325, 312, theme) };
  const glow = GLOW[look];
  const halo = round(192, night ? glow.lamp : "255, 246, 224");
  const soft = glow.soft.map((c) => round(128, night ? c : "255, 255, 255", 0.35));
  const gleam = round(48, "255, 255, 255");
  const shadow = round(64, "92, 40, 92", 0.2);
  // The strand behind is out of focus: its pearl is drawn small and laid down large.
  const [farPearl, farPen] = sheet(10, 10);
  farPen.drawImage(pearls[night ? 1 : 3], 1, 1, 8, 8);

  /** The end of a free strand, and the jewel's own box as it hangs there. */
  const drawJewel = (pen: CanvasRenderingContext2D, img: Sheet, s: Strand, alpha: number) => {
    const b = s.pearls[s.pearls.length - 1];
    const w = s.plan.size!;
    const h = (w * img.height) / img.width;
    pen.save();
    pen.globalAlpha = alpha;
    pen.translate(b.x, b.y);
    pen.rotate(s.tip.a);
    pen.drawImage(img, -w / 2, b.r * 0.5, w, h);
    pen.restore();
  };

  return function draw(pen: CanvasRenderingContext2D, width: number, height: number, f: Frame) {
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.imageSmoothingQuality = "high";

    pen.globalCompositeOperation = night ? "lighter" : "source-over";
    for (const m of f.soft) {
      const size = m.size;
      // It comes out of the dark at the top and is gone before the foot.
      pen.globalAlpha = m.strength * Math.min(1, m.y * 5, (1 - m.y) * 4);
      pen.drawImage(soft[m.hue % soft.length], m.x * width + Math.sin(f.time * 0.3 + m.beat) * 14 - size / 2, m.y * height - size / 2, size, size);
    }
    pen.globalCompositeOperation = "source-over";

    // Where the lamps are now, for the light they throw on the pearls around them.
    const lamps: { x: number; y: number; on: number }[] = [];
    let n = 0;
    for (const s of f.strands) {
      if (s.plan.jewel !== "lamp") continue;
      const b = s.pearls[s.pearls.length - 1];
      const beat = 1 + 0.07 * Math.sin(f.time * 1.1 + s.seed * 3);
      lamps.push({ x: b.x - Math.sin(s.tip.a) * s.plan.size!, y: b.y + Math.cos(s.tip.a) * s.plan.size! * 0.85, on: (f.lit[n++] ?? 1) * beat });
    }
    const light = (x: number, y: number) => {
      let sum = 0;
      for (const l of lamps) {
        const d2 = (l.x - x) ** 2 + (l.y - y) ** 2;
        if (d2 < 26000) sum += l.on * Math.exp(-d2 / 5200);
      }
      return Math.min(1, sum);
    };

    // By day everything on the wall throws a soft shadow.
    if (!night) {
      pen.globalAlpha = 0.13;
      for (const s of f.strands) {
        if (s.plan.far) continue;
        for (let i = 0; i < s.pearls.length; i += 2) {
          const b = s.pearls[i];
          const r = b.r * 3.1;
          pen.drawImage(shadow, b.x + 5 - r, b.y + 9 - r, r * 2, r * 2);
        }
      }
    }

    for (const s of f.strands) {
      if (!s.plan.far) continue;
      pen.globalAlpha = night ? 0.5 : 0.6;
      for (const b of s.pearls) pen.drawImage(farPearl, b.x - b.r * 1.5, b.y - b.r * 1.5, b.r * 3, b.r * 3);
    }

    pen.globalCompositeOperation = night ? "lighter" : "source-over";
    for (const l of lamps) {
      const r = night ? 84 : 46;
      pen.globalAlpha = l.on * (night ? 0.62 : 0.8);
      pen.drawImage(halo, l.x - r, l.y - r, r * 2, r * 2);
    }
    pen.globalCompositeOperation = "source-over";

    n = 0;
    for (const s of f.strands) {
      if (s.plan.far) continue;
      pen.globalAlpha = 1;
      const count = s.pearls.length;
      for (let i = 0; i < count; i++) {
        const b = s.pearls[i];
        // The glint runs from one side of the opening to the other, through every strand on its way.
        const past = b.x / width - f.sheen;
        const shine = Math.exp(-(past * past) / 0.0016);
        const step = Math.min(last, Math.round((night ? 0.42 : 0.7) * last + (light(b.x, b.y) * 0.8 + shine * 0.6) * last));
        pen.drawImage(pearls[step], b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        if (shine > 0.35) {
          pen.globalCompositeOperation = "lighter";
          pen.globalAlpha = (shine - 0.35) * (night ? 0.7 : 0.5);
          pen.drawImage(gleam, b.x - b.r * 0.3 - b.r * 1.7, b.y - b.r * 0.35 - b.r * 1.7, b.r * 3.4, b.r * 3.4);
          pen.globalCompositeOperation = "source-over";
          pen.globalAlpha = 1;
        }
      }
      const { jewel } = s.plan;
      if (!jewel) continue;
      const b = s.pearls[count - 1];
      if (jewel === "lamp") {
        const on = f.lit[n++] ?? 1;
        if (on < 1) drawJewel(pen, jewels.out[night ? 2 : 4], s, 1);
        if (on > 0) drawJewel(pen, jewels.lamp[last], s, Math.min(1, on));
      } else drawJewel(pen, jewels[jewel][Math.min(last, Math.round((night ? 0.55 : 0.8) * last + light(b.x, b.y) * 0.6 * last))], s, 1);
    }

    for (const b of f.bows) {
      const img = bows[b.ribbon][Math.min(last, Math.round((night ? 0.5 : 0.85) * last + light(b.x, b.y) * last))];
      const h = (b.width * 312) / 325;
      pen.save();
      pen.translate(b.x, b.y);
      pen.rotate(b.tilt + b.swing);
      if (!night) {
        pen.globalAlpha = 0.22;
        pen.drawImage(shadow, -b.width * 0.5, -h * 0.2, b.width * 1.1, h * 0.9);
      }
      pen.globalAlpha = 1;
      // The knot is what it turns on.
      pen.drawImage(img, -b.width * 0.5, -h * 0.37, b.width, h);
      pen.restore();
    }

    for (const m of f.dust) {
      const r = m.size;
      pen.globalAlpha = m.strength * Math.min(1, m.y * 7, (1 - m.y) * 4);
      pen.drawImage(pearls[night ? 4 : 5], m.x * width + Math.sin(f.time * 0.8 + m.beat) * 9 - r, m.y * height - r, r * 2, r * 2);
    }
    pen.globalAlpha = 1;
  };
}
