"use client";

import { domAnimation, LazyMotion, m } from "motion/react";

import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { useEnter } from "./use-enter";

/**
 * A photo that opens with a clip wipe, once, the first time it is seen: the frame draws open from the bottom while
 * the picture settles from slightly larger. Only clip-path and transform move. Still for people who ask for less motion.
 */
export function PhotoWipe({ children, className, immediate = false }: { children: React.ReactNode; className?: string; immediate?: boolean }) {
  const { ref, hidden, still } = useEnter<HTMLDivElement>(immediate);
  const go = { duration: duration.reveal, ease };
  return (
    <LazyMotion features={domAnimation}>
      <m.div ref={ref} className={cn("overflow-hidden", className)} initial={false} animate={{ clipPath: hidden ? "inset(100% 0% 0% 0%)" : "inset(0% 0% 0% 0%)" }} transition={hidden || still ? { duration: 0 } : go}>
        <m.div className="size-full" initial={false} animate={{ scale: hidden ? 1.14 : 1 }} transition={hidden || still ? { duration: 0 } : { ...go, duration: duration.reveal * 1.3 }}>
          {children}
        </m.div>
      </m.div>
    </LazyMotion>
  );
}
