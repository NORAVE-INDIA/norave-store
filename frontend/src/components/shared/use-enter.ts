"use client";

import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

/**
 * When an entrance has not played yet. Used by the headline rise and the photo wipe.
 *
 * - Content far below the first screen is sent whole, then hidden only once the browser has taken over, so it never
 *   flashes and a visitor without scripts still reads everything.
 * - Content that opens the page (`immediate`) starts hidden and plays as soon as the page is ready.
 * - People who ask for less motion see it whole and still from the first frame after the page takes over; the first
 *   render matches what the server sent, so the page never mismatches.
 */
export function useEnter<T extends HTMLElement>(immediate = false) {
  const ref = useRef<T>(null);
  const reduced = useReducedMotion() ?? false;
  const [armed, setArmed] = useState(immediate);
  const [ready, setReady] = useState(false);
  const still = reduced && ready;
  const seen = useInView(ref, { once: true, margin: "0px 0px -8% 0px" });

  useEffect(() => {
    // One frame after the page has taken over, so nothing flashes and nothing is set while the effect runs.
    const frame = requestAnimationFrame(() => {
      const el = ref.current;
      if (el && !immediate && el.getBoundingClientRect().top > window.innerHeight * 0.95) setArmed(true);
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [immediate]);

  const shown = !armed || still || (immediate ? ready : seen);
  return { ref, hidden: !shown, still };
}
