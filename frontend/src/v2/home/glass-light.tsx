"use client";

import { animate, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * The light that follows the pointer across the home page's glass cards (data-glass, design 18): it sets where the
 * pointer is on the card, and the card's own CSS draws the light, so it costs nothing per card. Draws nothing itself.
 * The page keeps its own colour behind the glass (owner, 8 Dec 2026), so design 18's clouds and grain are left out.
 */
export function GlassLight() {
  useEffect(() => {
    const follow = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.<HTMLElement>("[data-glass]");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", follow, { passive: true });
    return () => document.removeEventListener("pointermove", follow);
  }, []);
  return null;
}

/**
 * A thin light travelling round the edge of the pill it sits in (design 18's badge), once every five seconds. Its
 * parent is relative and round; still for a shopper who asks for less motion, and resting while off screen.
 */
export function EdgeLight() {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  // Only while the pill is on screen: once the shopper has scrolled on, the light rests instead of painting unseen.
  const seen = useInView(ref);

  useEffect(() => {
    if (reduce || !seen || !ref.current) return;
    // Carry on from where it rested, so the light never jumps when the pill comes back into view.
    const at = parseFloat(ref.current.style.getPropertyValue("--edge")) || 0;
    const run = animate(ref.current, { "--edge": [`${at}deg`, `${at + 360}deg`] }, { duration: 5, repeat: Infinity, ease: "linear" });
    return () => run.stop();
  }, [reduce, seen]);

  return (
    <span
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-[inherit] p-px [background:conic-gradient(from_var(--edge,0deg),transparent_0_62%,var(--foreground)_82%,transparent_96%)] [mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)]"
    />
  );
}
