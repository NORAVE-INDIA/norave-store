"use client";

import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { type PointerEvent, type MouseEvent, useRef, useState } from "react";

import { spring } from "../motion";

/** Sideways travel before a press on the dock becomes a drag, so a tap with a shaky thumb stays a tap. */
const START = 8;
/** A finger lifted this far above the dock lets go without choosing, like dragging off a button. */
const AWAY = 60;
/** How long after a lift the browser's own click may still come; it would open where the drag began. */
const LATE_CLICK_MS = 400;

const items = (nav: HTMLElement) => [...nav.querySelectorAll<HTMLElement>(":scope > a")];

/** Where the lens's left edge sits on screen at x = 0: inside the dock's border. */
const origin = (nav: HTMLElement) => nav.getBoundingClientRect().left + nav.clientLeft;

/** The dock item nearest the finger, by its middle. */
function nearest(list: HTMLElement[], x: number): HTMLElement | undefined {
  let best: HTMLElement | undefined;
  let gap = Infinity;
  for (const el of list) {
    const r = el.getBoundingClientRect();
    const d = Math.abs(r.left + r.width / 2 - x);
    if (d < gap) [best, gap] = [el, d];
  }
  return best;
}

/**
 * Drag along the phone dock (owner, 10 Dec 2026): a lens rides under the finger, between items too, and lifting the
 * finger opens the item nearest it, as a tap would, with the lens settling onto it. A plain tap is untouched. `x`
 * places the lens; `dragging` shows it.
 */
export function useDockDrag() {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const [dragging, setDragging] = useState(false);
  const press = useRef<{ id: number; from: number; on: boolean; over?: HTMLElement } | null>(null);
  const swallowUntil = useRef(0);

  const end = () => {
    press.current = null;
    setDragging(false);
  };

  return {
    x,
    dragging,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        // A second finger or the palm never takes over a drag under way.
        if (press.current?.on) return;
        swallowUntil.current = 0;
        if (e.button === 0) press.current = { id: e.pointerId, from: e.clientX, on: false };
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const p = press.current;
        if (!p || p.id !== e.pointerId) return;
        // A mouse let go away from the dock sends no lift here; moving over it again with no button held ends it.
        if (e.pointerType === "mouse" && !(e.buttons & 1)) return end();
        const nav = e.currentTarget;
        if (!p.on) {
          if (Math.abs(e.clientX - p.from) < START) return;
          p.on = true;
          // Held only once it is a drag: a captured tap would land on the dock, not on the item tapped.
          try {
            nav.setPointerCapture(e.pointerId);
          } catch {
            // The pointer already went; the drag still follows its moves over the dock.
          }
          setDragging(true);
        }
        const list = items(nav);
        const first = list[0];
        const last = list.at(-1);
        if (!first || !last) return;
        // The lens rides under the finger itself, halfway between two items too, kept within the first and last.
        const { left: min, width } = first.getBoundingClientRect();
        const max = last.getBoundingClientRect().left;
        // jump, not set: it also stops the settle from the last lift, which would pull the lens away from the finger.
        x.jump(Math.min(Math.max(e.clientX - width / 2, min), max) - origin(nav));
        p.over = nearest(list, e.clientX);
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        const p = press.current;
        // Another finger lifted while one drags leaves that drag as it is.
        if (p?.id !== e.pointerId) return;
        end();
        if (!p?.on) return;
        const nav = e.currentTarget;
        // The lens settles on the item it opens as it fades.
        if (p.over && !reduce) animate(x, p.over.getBoundingClientRect().left - origin(nav), spring.chip);
        if (e.clientY >= nav.getBoundingClientRect().top - AWAY) p.over?.click();
        // Set after the click above, so only the browser's own late click is held back.
        swallowUntil.current = performance.now() + LATE_CLICK_MS;
      },
      // The page took the gesture (a scroll) or the browser let go of the finger, so nothing is chosen.
      onPointerCancel: (e: PointerEvent<HTMLElement>) => {
        if (press.current?.id === e.pointerId) end();
      },
      // Only the dock's own hold: a touch starts held by the item it landed on, which lets go when the dock takes it.
      onLostPointerCapture: (e: PointerEvent<HTMLElement>) => {
        if (e.target === e.currentTarget && press.current?.on) end();
      },
      onClickCapture: (e: MouseEvent<HTMLElement>) => {
        if (performance.now() > swallowUntil.current) return;
        swallowUntil.current = 0;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}
