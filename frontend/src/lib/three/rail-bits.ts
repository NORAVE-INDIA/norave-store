import { CanvasTexture, SRGBColorSpace } from "three";

import type { ProductImage } from "@/lib/api/products";

import { displayFontFamily } from "./lettering";

/** Shared by the two trending rails in 3D: the price tag and how a photo reaches the canvas. */

/** The price, drawn on a small tag in the display font. */
export function priceTag(text: string, paper: string, ink: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 256, 112);
  // A fine edge, so a tag the colour of the page still reads as a tag.
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 108);
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.font = `600 50px ${displayFontFamily()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 146, 60, 200);
  ctx.beginPath();
  ctx.arc(30, 56, 9, 0, Math.PI * 2);
  ctx.fill();
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * The piece's name stamped into the board's foot: spaced capitals in the display face, like the wordmark, shrunk to
 * fit a long name. Drawn on clear ground, so the leather shows around the letters.
 */
export function nameStamp(text: string, ink: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 144;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const words = text.toUpperCase();
  let size = 64;
  for (; size > 28; size -= 2) {
    ctx.font = `500 ${size}px ${displayFontFamily()}`;
    ctx.letterSpacing = `${Math.round(size * 0.18)}px`;
    if (ctx.measureText(words).width <= 960) break;
  }
  ctx.fillText(words, 512, 76, 960); // A name too long even at the smallest size is narrowed rather than cut off.
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A clothing rail 3D model's address through the store's own media route, for the same reason as photos. */
export function modelURL(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return `/media${new URL(url).pathname}`;
  } catch {
    return null;
  }
}

/**
 * A photo's address through the store's own media route, so the canvas may read its pixels (the media host does
 * not allow other sites to). Takes the smallest file at least `width` wide.
 */
export function canvasURL(image: ProductImage | null | undefined, width = 640): string | null {
  const src = image?.sources.find((s) => s.width >= width)?.src ?? image?.sources.at(-1)?.src;
  if (!src) return null;
  try {
    return `/media${new URL(src).pathname}`;
  } catch {
    return null;
  }
}
