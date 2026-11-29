import { parseLine } from "@/components/shared/receipt-markup";
import { MAX_LINES } from "@/components/shared/thermal-printer";

/**
 * The receipt as a PNG, drawn on a canvas from the same lines the printer printed, in the store's own fonts and the
 * printer's paper and ink tokens, so what the shopper downloads is what they saw.
 */

const W = 720;
const PAD = 64;
const ROW = 42;
const SCALE = 2; // sharp on phone screens and in print

/** Text cut with "…" so it fits a width, as the printer does on screen. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (width <= 0) return "";
  if (ctx.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** "0.42em" at a font size as pixels for the canvas, or 0. */
function emPx(value: string, size: number): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? (value.endsWith("em") ? n * size : n) : 0;
}

export async function receiptPng(lines: string[]): Promise<Blob> {
  await document.fonts.ready;
  const rows = lines.slice(0, MAX_LINES).map(parseLine);
  const height = PAD * 2 + rows.length * ROW;
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.scale(SCALE, SCALE);

  const paper = cssVar("--printer-paper") || "white";
  const ink = cssVar("--printer-ink") || "black";
  const body = cssVar("--font-body");
  const fonts = {
    body: { family: body, size: 21, weight: 400, tracking: "0.01em", italic: false, upper: false },
    wordmark: { family: cssVar("--font-wordmark"), size: 32, weight: 400, tracking: cssVar("--tracking-wordmark"), italic: false, upper: true },
    title: { family: cssVar("--font-display"), size: 26, weight: 400, tracking: "0", italic: true, upper: false },
    label: { family: body, size: 14, weight: 500, tracking: cssVar("--tracking-label"), italic: false, upper: true },
  };

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, height);
  ctx.textBaseline = "middle";

  rows.forEach((r, i) => {
    const y = PAD + i * ROW + ROW / 2;
    ctx.strokeStyle = ink;
    if (r.k === "rule") {
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = ink;
      ctx.fillRect(PAD, y - 3, W - PAD * 2, 1);
      ctx.fillRect(PAD, y + 2, W - PAD * 2, 1.5);
      ctx.globalAlpha = 1;
      return;
    }
    if (r.k === "dash") {
      ctx.globalAlpha = 0.5;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD, y);
      ctx.lineTo(W - PAD, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      return;
    }
    if (r.k === "blank") return;
    const f = fonts[r.face];
    const size = r.bold ? f.size + 2 : f.size;
    ctx.font = `${f.italic ? "italic " : ""}${r.bold ? 600 : f.weight} ${size}px ${f.family}`;
    ctx.letterSpacing = `${r.bold ? 0.08 * size : emPx(f.tracking, size)}px`;
    ctx.fillStyle = ink;
    ctx.globalAlpha = r.face === "label" ? 0.55 : r.bold || r.face !== "body" ? 1 : 0.85;
    const left = f.upper ? r.left.toUpperCase() : r.left;
    const inner = W - PAD * 2;
    if (r.align === "center") {
      ctx.textAlign = "center";
      ctx.fillText(fit(ctx, left, inner), W / 2, y);
    } else {
      const indent = (left.length - left.trimStart().length) * 6;
      const right = r.right ? ctx.measureText(r.right).width + 24 : 0;
      ctx.textAlign = "left";
      ctx.fillText(fit(ctx, left.trimStart(), inner - indent - right), PAD + indent, y);
      if (r.right) {
        ctx.textAlign = "right";
        ctx.fillText(r.right, W - PAD, y);
      }
    }
    ctx.globalAlpha = 1;
  });

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"));
}
