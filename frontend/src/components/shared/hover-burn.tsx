"use client";

import { useEffect, useRef } from "react";

import { BACK, BURN, calm, createBurn } from "@/lib/photo-burn/burn";
import { cn } from "@/lib/utils";

import { BURN_CANVAS } from "./changing-photo";
import { TAPPED } from "./product-image";

/**
 * On a card with two photos, inside the frame and after both: pointing at the card burns the second through the first,
 * and leaving burns it back. The card's own fade stays underneath, and is what shows where less motion is asked for.
 */
export function HoverBurn() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const link = canvas?.closest("a");
    const photos = canvas?.parentElement?.querySelectorAll("img");
    if (!canvas || !link || photos?.length !== 2 || !window.matchMedia("(hover: hover)").matches) return;
    const burn = createBurn(canvas);
    let on = false;
    // Either photo burns through the other, so the way back is a change of its own; half way it only turns round.
    let towards: 0 | 1 = 1;
    const second = photos[1];
    const go = (photo: 0 | 1) => {
      const ms = photo ? BURN : BACK;
      if (burn.running()) return burn.turn(photo === towards ? 1 : 0, ms);
      towards = photo;
      burn.play({ from: [photos[1 - photo]], to: photos[photo], ms, back: !photo, hold: !photos[photo].complete, done: burn.clear });
    };
    const came = () => {
      if (towards === 1) burn.show(second);
      burn.land();
    };
    const enter = () => {
      if (on || calm()) return;
      on = true;
      go(1);
    };
    const leave = () => {
      if (!on || link.matches(":hover, :focus-visible")) return;
      on = false;
      go(0);
    };
    const focus = () => link.matches(":focus-visible") && enter();
    second.addEventListener("load", came);
    second.addEventListener("error", came);
    link.addEventListener("mouseenter", enter);
    link.addEventListener("mouseleave", leave);
    link.addEventListener("focus", focus);
    link.addEventListener("blur", leave);
    return () => {
      second.removeEventListener("load", came);
      second.removeEventListener("error", came);
      link.removeEventListener("mouseenter", enter);
      link.removeEventListener("mouseleave", leave);
      link.removeEventListener("focus", focus);
      link.removeEventListener("blur", leave);
      burn.clear();
    };
  }, []);
  return <canvas ref={ref} hidden aria-hidden className={cn(BURN_CANVAS, "transition-opacity", TAPPED)} />;
}
