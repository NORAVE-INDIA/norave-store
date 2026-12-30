import { CanvasTexture, SRGBColorSpace } from "three";

import { displayFontFamily } from "@/lib/three/lettering";

const W = 1024;
const H = 236;
/** The label's height for a width of one. */
export const FOOT_SHAPE = H / W;

const nameFont = (px: number) => `italic 500 ${px}px ${displayFontFamily("--font-headline")}`;
const priceFont = () => `500 66px ${displayFontFamily()}`;

/** Waits for the two faces the label is drawn in. A face that cannot load is drawn in the next one of its family. */
export async function footReady(): Promise<void> {
  await Promise.all([document.fonts.load(nameFont(96)), document.fonts.load(priceFont(), "₹0")]).catch(() => {});
}

/** "BlackBerry Classic, Canadian model, factory unlocked" hangs as "BlackBerry Classic": what follows a comma is on its own page. */
export const railName = (name: string) => name.split(",")[0].trim() || name;

/** The name in the headline face over the price, for the foot of a piece's frame. A long name is set smaller, then narrower. */
export function footLabel(name: string, price: string, ink: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  const line = railName(name);
  let size = 104;
  for (; size > 50; size -= 2) {
    ctx.font = nameFont(size);
    if (ctx.measureText(line).width <= W - 44) break;
  }
  ctx.fillText(line, W / 2, 104, W - 44);
  ctx.font = priceFont();
  ctx.fillText(price, W / 2, 196);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
