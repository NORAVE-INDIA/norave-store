import type { Grip, Push } from "./strand";

/** How near a string counts as on it, and how wide the hand touches: the pointer is fine, a finger is not. */
const MOUSE = { slop: 10, touch: 22 };
const FINGER = { slop: 20, touch: 32 };
/** The hand comes after the pointer by a hair, so a move told once a frame is smooth in between, and never faster than this in pixels a second. */
const FOLLOW = 0.22;
export const FASTEST = 2600;
/** A bow or a jewel pressed this long is meant to be held, whichever way the finger then goes. */
const MEANT_MS = 120;
/** After this long without news the hand is put down where it is now, not swept across from where it was. */
const STALE_MS = 120;

export type Hands = {
  /** Before each small step of the strands. */
  follow: (dt: number) => void;
  /** Once a frame: the open or closed hand over what can be held. */
  point: () => void;
  letGo: () => void;
  dispose: () => void;
};

/**
 * The shopper's hand among the pearls: the mouse, or one finger. Pressing on a bow, a jewel or a string takes hold of it
 * until it is let go. A finger holds on when it first moves sideways, or when it rested on a bow or a jewel before it
 * moved: a quick swipe up or down scrolls the page from anywhere. Links and buttons in front keep their press.
 */
export function pearlHands(area: HTMLElement, canvas: HTMLElement, push: Push, find: (x: number, y: number, slop: number) => Grip | null): Hands {
  const at = { x: -9999, y: 0, when: 0, mouse: false };
  let finger: number | null = null;
  /** What is under a finger that has not said yet whether it scrolls or pulls. */
  let maybe: { grip: Grip; x: number; y: number; when: number } | null = null;
  let cursor = "";

  const spot = (p: { clientX: number; clientY: number }): [number, number] => {
    const box = canvas.getBoundingClientRect();
    return [p.clientX - box.left, p.clientY - box.top];
  };
  const put = (x: number, y: number) => {
    push.x = at.x = x;
    push.y = at.y = y;
  };
  const go = (p: { clientX: number; clientY: number }, when: number) => {
    const [x, y] = spot(p);
    const ms = when - at.when;
    if (ms > 0 && ms < STALE_MS) {
      const air = (d: number) => Math.max(-5200, Math.min(5200, (d / ms) * 3000));
      push.vx = air(x - at.x);
      push.vy = air(y - at.y);
    } else if (!push.hold) put(x, y);
    at.x = x;
    at.y = y;
    at.when = when;
  };
  const letGo = () => {
    push.hold = maybe = null;
  };
  const pressable = (e: Event) => !(e.target instanceof Element && e.target.closest("a, button, input, select, textarea, label"));

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    at.mouse = true;
    push.touch = MOUSE.touch;
    // The button may have been let go where no window heard it.
    if (!e.buttons) letGo();
    go(e, e.timeStamp);
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !pressable(e)) return;
    put(...spot(e));
    push.hold = find(at.x, at.y, MOUSE.slop);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType === "mouse") letGo();
  };
  // A press that holds a string never marks the words or drags a picture.
  const onMark = (e: Event) => {
    if (push.hold) e.preventDefault();
  };

  const mine = (e: TouchEvent) => [...e.changedTouches].find((t) => t.identifier === finger);
  const onTouch = (e: TouchEvent) => {
    // The first finger stays the one that counts, for as long as it is really there.
    if (finger !== null && e.touches.length > 1) return;
    const t = e.changedTouches[0];
    finger = t.identifier;
    at.mouse = false;
    at.when = e.timeStamp;
    push.touch = FINGER.touch;
    put(...spot(t));
    letGo();
    const grip = pressable(e) ? find(at.x, at.y, FINGER.slop) : null;
    if (!grip) return;
    maybe = { grip, x: t.clientX, y: t.clientY, when: e.timeStamp };
    if (grip.firm) push.hold = grip;
  };
  const onDrag = (e: TouchEvent) => {
    const t = mine(e);
    if (!t) return;
    if (maybe) {
      // Said with the very first move: a phone does not ask again before it scrolls.
      const sideways = Math.abs(t.clientX - maybe.x) > Math.abs(t.clientY - maybe.y);
      const meant = maybe.grip.firm && e.timeStamp - maybe.when > MEANT_MS;
      push.hold = e.cancelable && (sideways || meant) ? maybe.grip : null;
      maybe = null;
    }
    if (push.hold && e.cancelable) e.preventDefault();
    go(t, e.timeStamp);
  };
  const onLift = (e: TouchEvent) => {
    if (!mine(e)) return;
    finger = null;
    letGo();
  };

  const heard = new AbortController();
  const { signal } = heard;
  window.addEventListener("pointermove", onMove, { signal, passive: true });
  window.addEventListener("pointerup", onUp, { signal });
  window.addEventListener("pointercancel", onUp, { signal });
  window.addEventListener("blur", letGo, { signal });
  area.addEventListener("pointerdown", onDown, { signal });
  area.addEventListener("selectstart", onMark, { signal });
  area.addEventListener("dragstart", onMark, { signal });
  area.addEventListener("touchstart", onTouch, { signal, passive: true });
  area.addEventListener("touchmove", onDrag, { signal, passive: false });
  area.addEventListener("touchend", onLift, { signal });
  area.addEventListener("touchcancel", onLift, { signal });

  return {
    follow(dt) {
      let [dx, dy] = [(at.x - push.x) * FOLLOW, (at.y - push.y) * FOLLOW];
      const far = Math.hypot(dx, dy);
      if (far < 0.01) dx = dy = 0;
      else if (far > FASTEST * dt) {
        dx *= (FASTEST * dt) / far;
        dy *= (FASTEST * dt) / far;
      }
      push.x += dx;
      push.y += dy;
      push.hx = dx / dt;
      push.hy = dy / dt;
    },
    point() {
      const next = push.hold ? "grabbing" : at.mouse && find(at.x, at.y, MOUSE.slop) ? "grab" : "";
      if (next !== cursor) area.style.cursor = cursor = next;
    },
    letGo,
    dispose() {
      heard.abort();
      letGo();
      area.style.cursor = "";
    },
  };
}
