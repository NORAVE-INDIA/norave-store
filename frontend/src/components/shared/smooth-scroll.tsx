"use client";

import { ReactLenis } from "lenis/react";
import { useReducedMotion } from "motion/react";

import "lenis/dist/lenis.css";

/**
 * Inertia scrolling for the whole page, so the wheel and trackpad glide
 * instead of stepping. Off for people who ask for less motion, where the
 * browser scrolls natively.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const still = useReducedMotion() ?? false;
  if (still) return <>{children}</>;
  return (
    <ReactLenis root options={{ lerp: 0.18, wheelMultiplier: 1.15, anchors: true }}>
      {children}
    </ReactLenis>
  );
}
