"use client";

import { Pause, Play } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";

import { holdColours, useColoursHeld } from "@/lib/side/hold-colours";

import { CHIP } from "../look";
import { duration, ease } from "../motion";

/** At the foot of the women's side: holds the moving colours still, or lets them go again. Not drawn where nothing moves anyway. */
export function ColoursChip() {
  const held = useColoursHeld();
  const reduce = useReducedMotion();
  const Icon = held ? Play : Pause;
  return (
    <button type="button" onClick={() => holdColours(!held)} className={`${CHIP} hidden women:inline-flex motion-reduce:hidden`}>
      <LazyMotion features={domAnimation}>
        <AnimatePresence mode="wait" initial={false}>
          <m.span
            key={held ? "held" : "moving"}
            className="inline-flex items-center gap-1.5"
            initial={{ opacity: 0, y: reduce ? 0 : 4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: duration.popover, ease: ease.out } }}
            exit={{ opacity: 0, y: reduce ? 0 : -4, transition: { duration: duration.press } }}
          >
            <Icon aria-hidden strokeWidth={1.5} className="size-4" />
            {held ? "Let the colours move" : "Hold the colours still"}
          </m.span>
        </AnimatePresence>
      </LazyMotion>
    </button>
  );
}
