"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useGlow } from "@/lib/season-look";

/** Across the screen, so both cards of a row are found. */
const ACROSS = [0.25, 0.75];

/**
 * A finger cannot hover, so on a phone the row of pieces at reading height is the one lit (W4, season-pool in
 * styles/season.css). One listener for every grid, however many pieces it holds.
 */
export function CardLight() {
  const glow = useGlow("product");
  const on = glow !== null && !glow.quiet;
  const path = usePathname();
  useEffect(() => {
    if (!on || !window.matchMedia("(hover: none)").matches) return;
    let lit: Element[] = [];
    let frame = 0;
    const light = (next: Element[]) => {
      lit.filter((c) => !next.includes(c)).forEach((c) => c.removeAttribute("data-lit"));
      next.forEach((c) => c.setAttribute("data-lit", ""));
      lit = next;
    };
    const look = () => {
      frame = 0;
      light(ACROSS.flatMap((x) => document.elementFromPoint(window.innerWidth * x, window.innerHeight / 2)?.closest(".season-pool") ?? []));
    };
    const ask = () => {
      frame ||= requestAnimationFrame(look);
    };
    window.addEventListener("scroll", ask, { passive: true });
    return () => {
      window.removeEventListener("scroll", ask);
      cancelAnimationFrame(frame);
      light([]);
    };
  }, [on, path]);
  return null;
}
