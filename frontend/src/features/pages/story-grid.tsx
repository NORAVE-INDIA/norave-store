"use client";

import { domAnimation, LazyMotion, m } from "motion/react";

import { useEnter } from "@/components/shared/use-enter";
import { duration, ease } from "@/lib/motion";

/** The stories' grid, rising into place as one. Never transparent, so it reads whole before the page wakes; still for less motion and in the new store. */
export function StoryGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  const { ref, hidden, still } = useEnter<HTMLUListElement>(true);
  return (
    <LazyMotion features={domAnimation}>
      <m.ul ref={ref} className={className} initial={false} animate={{ y: hidden ? 24 : 0 }} transition={hidden || still ? { duration: 0 } : { duration: duration.slow, ease }}>
        {children}
      </m.ul>
    </LazyMotion>
  );
}
