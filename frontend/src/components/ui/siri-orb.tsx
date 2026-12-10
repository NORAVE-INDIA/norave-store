"use client";

import { useAnimationFrame, useReducedMotion } from "motion/react";
import { type CSSProperties, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";
import "@/styles/siri-orb.css";

type SiriOrbProps = {
  size?: string;
  className?: string;
  /** In place of the house colours (styles/siri-orb.css). */
  colors?: { c1?: string; c2?: string; c3?: string };
  /** Seconds for one full turn at an even pace. */
  animationDuration?: number;
  /** How many times faster than its even pace it turns this moment (the voice sets it); 1 when left out. */
  pace?: RefObject<number>;
};

/**
 * The Siri orb from 21st.dev (owner, 11 Dec 2026): coloured light turning inside a ball. Its look is in
 * styles/siri-orb.css; Motion turns it by writing the angle each frame, so it can speed up and stands still with
 * reduced motion. Its colours are the house's own, set in that file.
 */
export default function SiriOrb({ size = "192px", className, colors, animationDuration = 20, pace }: SiriOrbProps) {
  const reduce = useReducedMotion();
  const orb = useRef<HTMLDivElement>(null);
  const angle = useRef(0);
  const sizeValue = parseInt(size.replace("px", ""), 10);
  const blurAmount = Math.max(sizeValue * 0.08, 8);
  const contrastAmount = Math.max(sizeValue * 0.003, 1.8);

  useAnimationFrame((_, delta) => {
    if (reduce || !orb.current) return;
    angle.current = (angle.current + (Math.min(delta, 50) / 1000) * (360 / animationDuration) * (pace?.current ?? 1)) % 360;
    orb.current.style.setProperty("--angle", `${angle.current}deg`);
  });

  return (
    <div
      ref={orb}
      className={cn("siri-orb", className)}
      // The size, and any colours given, are this orb's own settings, so they go in as its own CSS values.
      style={
        {
          width: size,
          height: size,
          "--c1": colors?.c1,
          "--c2": colors?.c2,
          "--c3": colors?.c3,
          "--blur-amount": `${blurAmount}px`,
          "--contrast-amount": contrastAmount,
        } as CSSProperties
      }
    />
  );
}
