import type { SeasonLook } from "@/lib/season";
import type { ResolvedTheme } from "@/lib/theme/theme";
import { qualityWatch, seeded } from "@/v2/season/window-lights";

import { type Mote, painter, type Painter, type Pictures, pictures } from "./pearl-paint";
import { hangAll, NO_PUSH, type Plan, plan, type Push, STEP, step, type Strand } from "./strand";

/** How long the strands take to come down, on the left and how much longer on the right, and when their lamps light, in seconds. */
const DOWN = 1.25;
const LATER = 0.35;
const LIGHTS_FROM = 1;
const LAMP_EVERY = 0.13;
const LAMP_TAKES = 0.6;
/** How long the opening stays dark at midnight before the lamps come back. */
const DARK = 0.7;
/** They start down once this many frames in a row came quickly, or after this long: while the hat is being made they would stick halfway. */
const CALM_FRAMES = 6;
const CALM_BY_MS = 4000;
/** The glint crosses the opening every so often. */
const SHEEN_EVERY = 7;
const SHEEN_TAKES = 2.6;

export type PearlScene = {
  /** The other look's light: its lamps go out one by one and come back in the new colour. `midnight` tells when. */
  turn: (look: SeasonLook, midnight?: { onRise: () => void; onEnd: (early: boolean) => void }) => void;
  dispose: () => void;
};
type Options = { look: SeasonLook; theme: ResolvedTheme; /** the hat stands beside the words */ hat: boolean; /** hung at once and never moving */ still: boolean; onReady: () => void; onGiveUp: () => void };

const smooth = (t: number) => {
  const v = Math.min(1, Math.max(0, t));
  return v * v * (3 - 2 * v);
};

/** The soft lights that come down, and the fine pearls in the air: snow at Christmas, rising like champagne for the New Year. */
function air(phone: boolean, beside: boolean): { soft: Mote[]; dust: Mote[] } {
  const next = seeded(20261224);
  // On a computer none of the soft lights comes down over the words.
  const across = () => (beside ? 0.44 + next() * 0.58 : next());
  const soft = Array.from({ length: phone ? 9 : 16 }, (_, i): Mote => {
    const big = next() ** 2;
    return { x: across(), y: next(), size: (phone ? 0.7 : 1) * (26 + big * 90), strength: 0.34 - big * 0.2, fall: 0.012 + next() * 0.018, beat: next() * 6.3, hue: i };
  });
  const dust = Array.from({ length: phone ? 26 : 54 }, (): Mote => {
    const x = next();
    // Behind the words they are only just there.
    const quiet = beside ? x < 0.44 : x > 0.2 && x < 0.8;
    return { x, y: next(), size: 0.8 + next() * 1.5, strength: quiet ? 0.28 : 0.85, fall: 0.03 + next() * 0.05, beat: next() * 6.3, hue: 0 };
  });
  return { soft, dust };
}

/** Draws her opening's pearls into this box and keeps them moving. Nothing runs while the box is out of sight. */
export async function createPearls(host: HTMLElement, { look: first, theme, hat, still, onReady, onGiveUp }: Options): Promise<PearlScene> {
  const pics: Pictures = await pictures();
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 size-full";
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no canvas");
  host.append(canvas);

  let look = first;
  let width = 0;
  let height = 0;
  let ratio = 1;
  let hung: Plan = { bows: [], strands: [] };
  let strands: Strand[] = [];
  let motes = air(true, false);
  let paint: Painter | null = null;
  let lamps = 0;
  let frame = 0;
  let before = 0;
  let spare = 0;
  let time = 0;
  let calm = 0;
  let waited = 0;
  let seen = true;
  let tired = false;
  let gone = false;
  /** A change of look under way: when it began, the look that comes, and whether its light is in. */
  let change: { at: number; to: SeasonLook; swapped: boolean; tell?: { onRise: () => void; onEnd: (early: boolean) => void } } | null = null;
  const swing = [0, 0, 0].map(() => ({ a: 0, v: 0 }));
  const push: Push = { ...NO_PUSH };
  const pointer = { x: -9999, y: 0, at: 0 };
  let scrolled = window.scrollY;

  // They are lowered like a curtain, slower and slower: never faster than they would fall, or the strings go slack and jump.
  const drop = () => Math.min(height * 0.62, 460) + 60;
  const takes = (x: number) => DOWN + LATER * Math.min(1, Math.max(0, x / Math.max(1, width)));
  const lift = (x: number) => drop() * (1 - Math.min(1, time / takes(x))) ** 2;
  const dress = () => {
    const largest = Math.max(...strands.flatMap((s) => (s.plan.far ? [] : s.pearls.map((p) => p.r))), 1);
    paint = painter(pics, theme, look, ratio, largest);
  };

  /** Hangs everything for the box as it is now. A new width hangs it afresh; the arrival is not played again. */
  const fit = () => {
    const box = host.getBoundingClientRect();
    if (box.width < 40 || box.height < 40 || (Math.abs(box.width - width) < 1 && Math.abs(box.height - height) < 24)) return;
    ({ width, height } = box);
    ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    hung = plan(width, height, first, !hat || width < 768);
    lamps = hung.strands.filter((s) => s.jewel === "lamp").length;
    motes = air(width < 768, hat && width >= 768);
    // A window resized later finds them already down.
    strands = still || time > 0 ? hangAll(hung) : hangAll(hung, lift, (x) => (2 * drop()) / takes(x));
    if (still) for (let i = 0; i < 240; i++) step(strands, hung.bows, NO_PUSH);
    dress();
    draw();
  };

  /** Each lamp's light: on from the two sides towards the middle as the strands arrive, and out and back when the look changes. */
  const lit = () => {
    const out: number[] = [];
    for (let i = 0; i < lamps; i++) {
      const order = Math.min(i, lamps - 1 - i);
      let on = still ? 1 : smooth((time - LIGHTS_FROM - order * LAMP_EVERY) / LAMP_TAKES);
      if (change) {
        const t = time - change.at;
        const every = change.tell ? LAMP_EVERY : LAMP_EVERY * 0.3;
        const back = lamps * every + LAMP_TAKES * 0.6 + (change.tell ? DARK : 0);
        on = Math.min(on, Math.max(1 - smooth((t - i * every) / (LAMP_TAKES * 0.6)), smooth((t - back - order * every) / LAMP_TAKES)));
      }
      out.push(on);
    }
    return out;
  };

  function draw() {
    const bows = hung.bows.map((b, i) => ({ ...b, y: b.y - (still ? 0 : lift(b.x)), swing: swing[i].a }));
    const run = (time % SHEEN_EVERY) / SHEEN_TAKES;
    paint?.(pen!, width, height, { strands, bows, lit: lit(), sheen: still || time < 2 || run > 1 ? -1 : -0.15 + run * 1.3, time, ...motes });
  }

  /** The change of look, moment by moment. */
  const turning = () => {
    if (!change) return;
    const t = time - change.at;
    const every = change.tell ? LAMP_EVERY : LAMP_EVERY * 0.3;
    const dark = lamps * every + LAMP_TAKES * 0.6;
    if (!change.swapped && t >= dark) {
      change.swapped = true;
      look = change.to;
      dress();
    }
    if (change.swapped && change.tell && t >= dark + DARK) {
      change.tell.onRise();
      const { onEnd } = change.tell;
      change.tell = undefined;
      // From here it is an ordinary change that began earlier, so the lamps come back at the same moment.
      change.at = time - lamps * LAMP_EVERY * 0.3 - LAMP_TAKES * 0.6;
      onEnd(false);
    } else if (!change.tell && t > dark + LAMP_TAKES + lamps * every) change = null;
  };

  const move = (dt: number) => {
    time += dt;
    push.time = time;
    push.lift = lift;
    // The pointer's own speed, let go of quickly once it rests.
    push.vx *= 0.86;
    push.vy *= 0.86;
    const now = window.scrollY;
    push.scroll += ((Math.max(-1, Math.min(1, (now - scrolled) / 60)) * 900) - push.scroll) * 0.25;
    scrolled = now;
    spare = Math.min(spare + dt, 0.05);
    while (spare >= STEP) {
      step(strands, hung.bows, push);
      spare -= STEP;
    }
    hung.bows.forEach((b, i) => {
      const s = swing[i];
      const near = Math.max(0, 1 - Math.hypot(push.x - b.x, push.y - b.y) / 160);
      s.v += (-60 * s.a - 5 * s.v + push.scroll * 0.0022 + near * push.vx * 0.0006 + 0.05 * Math.sin(time * 0.8 + i * 2)) * dt;
      s.a += s.v * dt;
    });
    const down = look === "christmas" ? 1 : -1;
    for (const m of motes.soft) m.y = (m.y + m.fall * dt) % 1;
    for (const m of motes.dust) m.y = (m.y + down * m.fall * dt + 1) % 1;
    turning();
  };

  const watch = qualityWatch();
  const loop = (now: number) => {
    frame = 0;
    if (gone || !seen) return;
    const ms = before ? now - before : 16;
    before = now;
    if (time === 0) {
      calm = ms < 34 ? calm + 1 : 0;
      waited += ms;
      if (calm < CALM_FRAMES && waited < CALM_BY_MS) {
        frame = requestAnimationFrame(loop);
        return;
      }
    }
    if (time > 2.5 && watch(ms) === "still") {
      // A device that cannot keep up keeps the pearls as they hang.
      tired = true;
      onGiveUp();
      return;
    }
    move(Math.min(ms, 50) / 1000);
    draw();
    frame = requestAnimationFrame(loop);
  };
  const run = () => {
    if (still || tired || gone || frame || !seen || document.visibilityState !== "visible") return;
    before = 0;
    frame = requestAnimationFrame(loop);
  };

  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const box = canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const ms = e.timeStamp - pointer.at;
    if (ms > 0 && ms < 120) {
      push.vx = Math.max(-5200, Math.min(5200, ((x - pointer.x) / ms) * 3000));
      push.vy = Math.max(-5200, Math.min(5200, ((y - pointer.y) / ms) * 3000));
    }
    push.x = pointer.x = x;
    push.y = pointer.y = y;
    pointer.at = e.timeStamp;
  };

  fit();
  const sizes = new ResizeObserver(fit);
  sizes.observe(host);
  const sight = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    run();
  });
  sight.observe(host);
  if (!still) {
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", run);
  }
  onReady();
  run();

  return {
    turn(to, tell) {
      if (to === look && !change) return;
      if (still || tired) {
        look = to;
        dress();
        draw();
        tell?.onRise();
        return;
      }
      change = { at: time, to, swapped: false, tell };
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(frame);
      sizes.disconnect();
      sight.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", run);
      if (change?.tell) {
        change.tell.onRise();
        change.tell.onEnd(true);
      }
      canvas.remove();
    },
  };
}
