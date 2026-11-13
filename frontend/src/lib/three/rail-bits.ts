import { CanvasTexture, SRGBColorSpace } from "three";

import type { ProductImage } from "@/lib/api/products";

import { displayFontFamily } from "./studio";

/** Shared by the two trending rails in 3D: the price tag and how a photo reaches the canvas. */

/** The price, drawn on a small tag in the display font. */
export function priceTag(text: string, paper: string, ink: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 256, 112);
  ctx.fillStyle = ink;
  ctx.font = `500 46px ${displayFontFamily()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 140, 60);
  ctx.beginPath();
  ctx.arc(30, 56, 9, 0, Math.PI * 2);
  ctx.fill();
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
