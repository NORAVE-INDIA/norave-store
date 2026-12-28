"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useState } from "react";

import { RollText } from "@/components/shared/dropdown/roll-text";
import { duration, ease } from "@/v2/motion";

/** The number of pieces on the bag's icon, in the header and the phone's dock: it rolls up as pieces come in and down as they go. */
export function BagCount({ count, className }: { count: number; className: string }) {
  const still = useReducedMotion() ?? false;
  const [was, setWas] = useState({ count, up: 1 });
  if (was.count !== count) setWas({ count, up: count > was.count ? 1 : -1 });
  const away = { opacity: 0, scale: still ? 1 : 0.8 };
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        {count > 0 ? (
          <m.span
            aria-hidden
            initial={away}
            animate={{ opacity: 1, scale: 1, transition: { duration: duration.popover, ease: ease.out } }}
            exit={{ ...away, transition: { duration: duration.press } }}
            className={className}
          >
            <RollText text={String(count)} direction={was.up} animate />
          </m.span>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
