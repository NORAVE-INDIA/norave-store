import { CanvasTexture, SRGBColorSpace } from "three";

/** The family the display token (or the headline one) resolves to, as a real name the canvas can use. */
export function displayFontFamily(token: "--font-display" | "--font-headline" = "--font-display"): string {
  const probe = document.createElement("span");
  probe.style.fontFamily = `var(${token})`;
  document.body.appendChild(probe);
  const family = getComputedStyle(probe).fontFamily;
  probe.remove();
  return family || "serif";
}

/** The house mark, diamond over the wordmark, drawn for the plate on the hat's band. Transparent around the letters. */
export function houseMark(colour: string): CanvasTexture {
  const w = 1246; // the plate's own shape (hat-geometry.ts), or the letters come out stretched
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = colour;
  const family = displayFontFamily();
  ctx.font = "500 86px " + family;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const word = "NORAVÉ";
  const tracking = 17; // as the master logo, 25 to 130
  const widths = [...word].map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (word.length - 1);
  let x = w / 2 - total / 2;
  [...word].forEach((c, i) => {
    ctx.fillText(c, x + widths[i] / 2, h * 0.62);
    x += widths[i] + tracking;
  });
  ctx.save();
  ctx.translate(w / 2, h * 0.285);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-17, -17, 34, 34);
  ctx.restore();
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
