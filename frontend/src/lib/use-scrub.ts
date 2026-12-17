import { useRef } from "react";

/** The dot whose middle is nearest the finger; past either end, the end one. */
export function nearestDot(centres: number[], x: number): number {
  let best = 0;
  centres.forEach((c, i) => {
    if (Math.abs(c - x) < Math.abs(centres[best] - x)) best = i;
  });
  return best;
}

/**
 * A row of dots a finger (or the mouse) can scrub: pressed and slid along the row, it picks each dot it passes once, in
 * order, so the page can follow the finger. Spread the handlers on the row and give it the ref; each child is one dot.
 * Give the row touch-pan-y, so up and down still scroll the page and only a sideways slide is taken.
 */
export function useScrub<T extends HTMLElement>(onPick: (i: number) => void) {
  const ref = useRef<T>(null);
  const last = useRef(-1);
  const pickAt = (x: number) => {
    const dots = ref.current ? [...ref.current.children] : [];
    const i = nearestDot(
      dots.map((d) => {
        const r = d.getBoundingClientRect();
        return r.left + r.width / 2;
      }),
      x,
    );
    if (i === last.current) return;
    last.current = i;
    onPick(i);
  };
  return {
    ref,
    onPointerDown: (e: React.PointerEvent<T>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      last.current = -1;
      pickAt(e.clientX);
    },
    onPointerMove: (e: React.PointerEvent<T>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) pickAt(e.clientX);
    },
    onPointerUp: (e: React.PointerEvent<T>) => e.currentTarget.releasePointerCapture(e.pointerId),
    onPointerCancel: (e: React.PointerEvent<T>) => e.currentTarget.releasePointerCapture(e.pointerId),
  };
}
