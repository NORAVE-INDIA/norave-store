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

const items = (nav: HTMLElement) => [...nav.querySelectorAll<HTMLElement>(":scope > a, :scope > button")];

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
 * Drag along the phone dock (owner, 10 Dec 2026): a lens slides onto the item under the finger and lifting the finger
 * opens that item, as a tap would, so what the lens sits on is what opens. A plain tap is untouched. `x` places the
 * lens; `dragging` shows it.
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
        const over = nearest(items(nav), e.clientX);
        if (!over || over === p.over) return;
        const left = over.getBoundingClientRect().left - nav.getBoundingClientRect().left;
        // The first item jumps the lens under the finger; each next one slides it across.
        if (!p.over || reduce) x.jump(left);
        else animate(x, left, spring.chip);
        p.over = over;
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        const p = press.current;
        end();
        if (!p?.on) return;
        if (e.clientY >= e.currentTarget.getBoundingClientRect().top - AWAY) p.over?.click();
        // Set after the click above, so only the browser's own late click is held back.
        swallowUntil.current = performance.now() + LATE_CLICK_MS;
      },
      // The page took the gesture (a scroll) or the browser let go of the finger, so nothing is chosen.
      onPointerCancel: end,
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
