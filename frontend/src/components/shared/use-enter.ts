"use client";

import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { inV2Store } from "@/v2/look";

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
  // The new store has no entrances at all (STORE-V2-PLAN section 3), so there it takes the still path too.
  const [v2, setV2] = useState(false);
  const still = (reduced || v2) && ready;
  const seen = useInView(ref, { once: true, margin: "0px 0px -8% 0px" });

  useEffect(() => {
    // One frame after the page has taken over, so nothing flashes and nothing is set while the effect runs.
    const frame = requestAnimationFrame(() => {
      const el = ref.current;
      const inV2 = inV2Store();
      if (el && !immediate && !inV2 && el.getBoundingClientRect().top > window.innerHeight * 0.95) setArmed(true);
      setV2(inV2);
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [immediate]);

  const shown = !armed || still || (immediate ? ready : seen);
  return { ref, hidden: !shown, still };
}
