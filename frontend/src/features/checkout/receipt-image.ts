import { parseLine } from "@/components/shared/receipt-markup";
import { MAX_LINES } from "@/components/shared/thermal-printer";

/**
 * The receipt as a picture and a PDF, drawn on a canvas from the same lines the printer printed, in the store's own fonts and the
 * printer's paper and ink tokens, so what the shopper downloads is what they saw.
 */

const W = 720;
const PAD = 64;
const ROW = 42;
const SCALE = 3; // sharp on phone screens and in print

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

/** The receipt drawn as a JPEG (for the popup) and as a one page PDF holding that picture (for the download). */
export async function receiptFiles(lines: string[]): Promise<{ jpeg: Blob; pdf: Blob }> {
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
  const titleScale = Number.parseFloat(cssVar("--printer-title-scale")) || 1;
  const fonts = {
    body: { family: body, size: 21, weight: 400, tracking: "0.01em", italic: false, upper: false },
    wordmark: { family: cssVar("--font-wordmark"), size: 32, weight: 400, tracking: cssVar("--tracking-wordmark"), italic: false, upper: true },
    title: { family: cssVar("--printer-title") || cssVar("--font-display"), size: 26, weight: 400, tracking: "0", italic: true, upper: false },
    label: { family: body, size: 14, weight: 500, tracking: cssVar("--tracking-label"), italic: false, upper: true },
  };

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, height);
  ctx.textBaseline = "middle";

  rows.forEach((r, i) => {
    const y = PAD + i * ROW + ROW / 2;
    ctx.strokeStyle = ink;
    if (r.k === "mark") {
      ctx.save();
      ctx.fillStyle = ink;
      ctx.translate(W / 2, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
      return;
    }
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
    const size = r.face === "title" ? f.size * titleScale : r.bold ? f.size + 2 : f.size;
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

  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/jpeg", 0.92));
  const pdf = jpegPdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height, W * 0.75, height * 0.75);
  return { jpeg, pdf };
}

/**
 * A one page PDF showing a JPEG at a page size in points. PDF reads JPEG as it is (the DCTDecode filter), so no
 * library is needed: five objects, a cross reference table and a trailer.
 */
export function jpegPdf(jpeg: Uint8Array, px: number, py: number, w: number, h: number): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const add = (b: Uint8Array | string) => {
    const bytes = typeof b === "string" ? enc.encode(b) : b;
    parts.push(bytes);
    size += bytes.length;
  };
  const obj = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = size;
    add(`${n} 0 obj\n${body}\n`);
    if (stream) {
      add("stream\n");
      add(stream);
      add("\nendstream\n");
    }
    add("endobj\n");
  };
  const draw = enc.encode(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} 0 0 cm /Im0 Do Q`);
  add("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w.toFixed(2)} ${h.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${px} /Height ${py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  obj(5, `<< /Length ${draw.length} >>`, draw);
  const xref = size;
  add(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
