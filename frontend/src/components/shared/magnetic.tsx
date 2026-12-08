"use client";

import { domAnimation, LazyMotion, m, useMotionValue, useReducedMotion, useSpring } from "motion/react";

import { useAfterPaint } from "@/lib/use-after-paint";
import { cn } from "@/lib/utils";

/** The most the button leans toward the pointer, in pixels. */
const PULL = 6;

/**
 * The main buttons lean a few pixels toward a mouse pointer that comes near, and settle back when it leaves.
 * Critically damped (no bounce). Nothing on touch screens, and still for people who ask for less motion.
 */
export function Magnetic({ children, className }: { children: React.ReactNode; className?: string }) {
  // After the first paint, so the page always matches what the server sent.
  const reduced = useReducedMotion() ?? false;
  const still = useAfterPaint() && reduced;
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 30, mass: 0.5 });
  const sy = useSpring(y, { stiffness: 260, damping: 30, mass: 0.5 });
  if (still) return <span className={cn("inline-flex", className)}>{children}</span>;
  const lean = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - (box.left + box.width / 2)) / (box.width / 2);
    const dy = (e.clientY - (box.top + box.height / 2)) / (box.height / 2);
    x.set(Math.max(-1, Math.min(1, dx)) * PULL);
    y.set(Math.max(-1, Math.min(1, dy)) * PULL);
  };
  const rest = () => {
    x.set(0);
    y.set(0);
  };
  return (
    <LazyMotion features={domAnimation}>
      <m.span className={cn("inline-flex", className)} style={{ x: sx, y: sy }} onPointerMove={lean} onPointerLeave={rest} onPointerCancel={rest}>
        {children}
      </m.span>
    </LazyMotion>
  );
}
