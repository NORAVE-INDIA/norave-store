import { animate } from "motion/react";

import { throughStore } from "@/lib/media-url";
import { ease } from "@/lib/motion";

import { type Painter, painter } from "./painter";

/** Milliseconds of the whole curve, as in the original, and quicker for the way back when a pointer leaves. */
export const BURN = 1500;
export const BACK = 1000;
/** Where on that curve a change begins: before this nothing would be seen, and a tap must be answered at once. */
const START = 0.25;
/** Where it stays while a photo is still coming, how far it breathes there, and for how long at most. */
const HOLD = 0.42;
const BREATH = 0.1;
const LONGEST = 12_000;
/** Milliseconds a sharper copy takes to come in over the small one. */
const SHARPEN = 220;
/** The most pixels drawn per frame; past this the eye gains nothing while the photo moves. */
const MOST = 1_500_000;

/** Quintic in and out, the original's curve: it leaves and lands still, and hurries the middle. */
export const curve = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (2 - 2 * t) ** 5 / 2);
/** Where on the curve a progress stands. */
export const uncurve = (p: number) => (p < 0.5 ? (p / 16) ** 0.2 : 1 - (2 - 2 * p) ** 0.2 / 2);

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const after = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));
const isIn = (img: HTMLImageElement | null): img is HTMLImageElement => img !== null && img.complete && img.naturalWidth > 0;

/** Draws a photo cropped to fill the canvas, as on the page. */
function fill(page: CanvasRenderingContext2D, img: HTMLImageElement) {
  const { width: w, height: h } = page.canvas;
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const [iw, ih] = [img.naturalWidth * scale, img.naturalHeight * scale];
  page.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
}

type Start = {
  /** The photo on show, best copy first. Half way through another change it goes on from what is on the screen. */
  from: (HTMLImageElement | null)[];
  /** The new photo, or a small copy of it. While not even that is here, the old photo stirs alone. */
  to: HTMLImageElement | null;
  ms: number;
  /** Back to an earlier photo: it drifts the other way. */
  back?: boolean;
  /** It stays half way until `land`. */
  hold?: boolean;
  done: () => void;
};

export type Burn = {
  /** Burns one photo through the other. The first frame is drawn at once. */
  play: (start: Start) => void;
  /** Brings in a better copy of the new photo. */
  show: (img: HTMLImageElement) => void;
  /** What a held burn was waiting for is here: it burns on to the end. */
  land: () => void;
  /** Turns a burn under way: on to its new photo (1) or back to its old one (0). */
  turn: (target: 0 | 1, ms: number) => void;
  running: () => boolean;
  /** Lets the old photo fade, for a device that asks for less motion or has no graphics for more. */
  fade: (from: HTMLImageElement | null, done: () => void) => void;
  /** Stops and shows the page's own photo. */
  clear: () => void;
};

/** The change of one photo's frame, drawn on the canvas that lies over it. */
export function createBurn(canvas: HTMLCanvasElement): Burn {
  let paint: Painter | null = null;
  let photos: Record<"from" | "to" | "sharp", WebGLTexture> | null = null;
  let frame = 0;
  let progress = 0;
  let sharpness = 0;
  let last = 0;
  let goal: 0 | 1 = 1;
  let direction: 1 | -1 = 1;
  let pace = BURN;
  let held = false;
  let breath = 0;
  let finish = () => {};
  let fading: { stop: () => void } | null = null;

  const free = () => {
    for (const texture of new Set(photos ? Object.values(photos) : [])) paint?.free(texture);
    photos = null;
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    fading?.stop();
    fading = null;
    canvas.style.opacity = "";
  };
  /** Shows the canvas at the size it has on the page. */
  const open = () => {
    canvas.hidden = false;
    const { clientWidth: w, clientHeight: h } = canvas;
    const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST / Math.max(1, w * h)));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
  };
  const clear = () => {
    stop();
    free();
    canvas.hidden = true;
    // A photo's worth of memory: given back until the next change.
    canvas.width = canvas.height = 0;
  };
  /** A photo as it stands in the frame, for the painter. Through a canvas, as the browser has it unpacked already. */
  const read = (img: HTMLImageElement) => {
    const crop = document.createElement("canvas");
    crop.width = canvas.width;
    crop.height = canvas.height;
    const page = crop.getContext("2d");
    if (!page) return null;
    fill(page, img);
    return paint?.read(crop) ?? null;
  };
  const draw = () => {
    const page = canvas.getContext("2d");
    return page !== null && photos !== null && paint !== null && paint.draw(page, { ...photos, sharpness, progress, direction });
  };
  const step = (now: number) => {
    // A frame that came late moves it on by no more than a few, so it never jumps.
    const ms = Math.min(50, Math.max(0, now - last));
    last = now;
    if (photos && photos.sharp !== photos.to) {
      sharpness = Math.min(1, sharpness + ms / SHARPEN);
      if (sharpness === 1) {
        if (photos.to !== photos.from) paint?.free(photos.to);
        photos.to = photos.sharp;
      }
    }
    if (held && goal === 1 && progress >= HOLD - BREATH) {
      // It breathes here for as long as the photo needs, from where it is, so it never seems stuck.
      breath += ms / 420;
      progress += (HOLD + BREATH * Math.sin(breath) - progress) * Math.min(1, ms / 160);
    } else {
      const t = uncurve(progress) + (goal === 1 ? ms : -ms) / pace;
      progress = goal === 0 && t <= START ? 0 : curve(Math.min(1, t));
    }
    if (draw() && progress !== goal) {
      frame = requestAnimationFrame(step);
      return;
    }
    frame = 0;
    finish();
  };
  const fade = (from: HTMLImageElement | null, done: () => void) => {
    stop();
    open();
    const page = canvas.getContext("2d");
    if (page && isIn(from)) fill(page, from);
    fading = animate(canvas, { opacity: [1, 0] }, { duration: 0.28, ease, onComplete: done });
  };

  return {
    play({ from, to, ms, back = false, hold = false, done }) {
      paint = painter();
      const midway = frame !== 0;
      stop();
      const old = midway ? paint?.read(canvas) : undefined;
      free();
      if (!midway) open();
      const here = from.find(isIn);
      const start = old ?? (paint && here ? read(here) : null);
      // No graphics for it, or a photo the browser may not read: it fades.
      if (!start) return fade(here ?? null, done);
      const next = isIn(to) ? (read(to) ?? start) : start;
      photos = { from: start, to: next, sharp: next };
      progress = curve(START);
      sharpness = breath = 0;
      goal = 1;
      direction = back ? -1 : 1;
      pace = ms;
      held = hold;
      finish = done;
      draw();
      last = performance.now();
      frame = requestAnimationFrame(step);
    },
    show(img) {
      const better = frame && photos && isIn(img) ? read(img) : null;
      if (!photos || !better) return;
      if (photos.sharp !== photos.to) paint?.free(photos.sharp);
      photos.sharp = better;
      sharpness = 0;
    },
    land() {
      held = false;
    },
    turn(target, ms) {
      goal = target;
      pace = ms;
    },
    running: () => frame !== 0,
    fade,
    clear,
  };
}

type Change = {
  /** The page's own photo on show, and the file of its smallest copy for when the photo itself is not in yet. */
  old: () => HTMLImageElement | null;
  oldSmall: string;
  /** The file of the next photo's smallest copy, most likely here already: the small photo that was tapped. */
  small: string;
  back?: boolean;
  /** The old photo now lies over the page's: put the next one there. */
  covered: () => void;
  /** The page's own next photo: the change stays over it until it can be painted. */
  next: () => HTMLImageElement | null;
  /** Only a fade, for a photo that is a backdrop to another. */
  soft?: boolean;
};

/** A file the page has already, at the store's own address, as only those may be drawn by the painter. */
function copyOf(src: string): HTMLImageElement {
  const img = new Image();
  img.src = throughStore(src) ?? src;
  return img;
}

/**
 * Changes one photo for another, starting in the same moment it is asked for. While the large photo is on its way the
 * change stays half way with the small copy in it, so a tap is always seen to be answered (owner, 29 Dec 2026), and it
 * ends only on the finished photo. The page's own photo is swapped under the canvas, so nothing blinks. Gives back a
 * way to call it off.
 */
export function changePhoto(burn: Burn, change: Change): { drop: () => void } {
  let live = true;
  let sharp = false;
  if (change.soft || calm()) {
    burn.fade(change.old(), burn.clear);
    change.covered();
    return { drop: () => undefined };
  }
  const small = copyOf(change.small);
  burn.play({ from: [change.old(), copyOf(change.oldSmall)], to: small, ms: BURN, back: change.back, hold: true, done: burn.clear });
  if (!small.complete) small.addEventListener("load", () => live && !sharp && burn.show(small), { once: true });
  change.covered();
  // The page puts its photo in on its next frame. Told by decode and not by load: one that is in but not yet unpacked
  // would leave the frame pale for a moment.
  const own = after(50).then(async () => {
    const img = change.next();
    await img?.decode();
    if (!live || !img) return;
    sharp = true;
    burn.show(img);
  });
  void Promise.race([own.catch(() => undefined), after(LONGEST)]).then(() => {
    if (live) burn.land();
  });
  return {
    /** A newer change takes over: this one says no more about what is on the canvas. */
    drop() {
      live = false;
    },
  };
}
