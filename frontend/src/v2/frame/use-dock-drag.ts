"use client";

import { type PointerEvent, type MouseEvent, useRef, useState } from "react";

/** Sideways travel before a press on the dock becomes a drag, so a tap with a shaky thumb stays a tap. */
const START = 8;
/** A finger lifted this far above the dock lets go without choosing, like dragging off a button. */
const AWAY = 60;
/** How long after a lift the browser's own click may still come; it would open where the drag began. */
const LATE_CLICK_MS = 400;

/**
 * The item under the finger, or the one nearest it; null once the finger is well above the dock. Items move as one opens,
 * so the open one (`now`) stays chosen while the finger is still on it, and a still finger never changes item.
 */
function under(nav: HTMLElement, e: PointerEvent, now: number | null): number | null {
  if (e.clientY < nav.getBoundingClientRect().top - AWAY) return null;
  const gaps = [...nav.querySelectorAll(":scope > a")].map((el) => {
    const { left, right } = el.getBoundingClientRect();
    return Math.max(left - e.clientX, e.clientX - right, 0);
  });
  return now !== null && gaps[now] === 0 ? now : gaps.indexOf(Math.min(...gaps));
}

/**
 * Slide along the phone dock (owner, 10 Dec 2026): `over` is the item under the finger, which opens as the finger
 * reaches it (owner, 29 Dec 2026), and lifting the finger there opens its page, as a tap would. A plain tap is untouched.
 */
export function useDockDrag() {
  const [over, setOver] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const press = useRef<{ id: number; from: number; on: boolean; over: number | null } | null>(null);
  const swallowUntil = useRef(0);

  const end = () => {
    press.current = null;
    setDragging(false);
    setOver(null);
  };

  return {
    over,
    dragging,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        // A second finger or the palm never takes over a drag under way.
        if (press.current?.on) return;
        swallowUntil.current = 0;
        if (e.button === 0) press.current = { id: e.pointerId, from: e.clientX, on: false, over: null };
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
        p.over = under(nav, e, p.over);
        setOver(p.over);
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        const p = press.current;
        // Another finger lifted while one drags leaves that drag as it is.
        if (p?.id !== e.pointerId) return;
        end();
        if (!p?.on) return;
        const nav = e.currentTarget;
        const at = under(nav, e, p.over);
        if (at !== null) nav.querySelectorAll<HTMLElement>(":scope > a")[at].click();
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
