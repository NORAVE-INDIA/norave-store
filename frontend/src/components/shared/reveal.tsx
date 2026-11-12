"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";

import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Props = {
  children: React.ReactNode;
  className?: string;
  /** Seconds to wait once in view, for a soft stagger between neighbours. */
  delay?: number;
  /** Plays at once instead of waiting to scroll into view. */
  immediate?: boolean;
};

/**
 * A block that rises softly into place the first time it scrolls into view.
 * Shown at once for people who ask for less motion.
 */
export function Reveal({ children, className, delay = 0, immediate = false }: Props) {
  const still = useReducedMotion() ?? false;
  if (still) return <div className={className}>{children}</div>;
  return (
    <LazyMotion features={domAnimation}>
      <m.div
        className={cn("will-change-[transform,opacity]", className)}
        initial={{ opacity: 0, y: 28 }}
        {...(immediate ? { animate: { opacity: 1, y: 0 } } : { whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "0px 0px -12% 0px" } })}
        transition={{ duration: duration.reveal, ease, delay }}
      >
        {children}
      </m.div>
    </LazyMotion>
  );
}
