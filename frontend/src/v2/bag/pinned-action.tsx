"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { duration, ease } from "../motion";

/** True while the element is out of view (above or below). The newest entry wins: a busy page can hand over several at once. */
function useAway(own: RefObject<HTMLDivElement | null>) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = own.current;
    if (!el) return;
    const watch = new IntersectionObserver((entries) => setAway(!entries[entries.length - 1].isIntersecting));
    watch.observe(el);
    return () => watch.disconnect();
  }, [own]);
  return away;
}

/** The bar at the foot of a phone screen, just above the dock; phones only. */
function FootBar({ show, children }: { show: boolean; children: ReactNode }) {
  const still = useReducedMotion() ?? false;
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {show ? (
          <m.div
            initial={still ? { opacity: 0 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: duration.sheetOut } }}
            transition={{ duration: duration.sheetIn, ease: ease.out }}
            className="fixed inset-x-0 bottom-[calc(max(14px,env(safe-area-inset-bottom))+4.75rem)] z-30 px-(--gutter) md:bottom-4 lg:hidden"
          >
            <div className="mx-auto max-w-md rounded-[1.875rem] bg-card/90 p-1.5 shadow-lift backdrop-blur-md">{children}</div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}

/**
 * A button, and a copy of it held at the foot of a phone screen while it is out of view: the bag's checkout. Never on
 * the product page, where the bar covered the piece's name, price and details (owner, 10 Dec 2026).
 */
export function PinnedAction({ children }: { children: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const away = useAway(own);
  return (
    <>
      <div ref={own}>{children}</div>
      <FootBar show={away}>{children}</FootBar>
    </>
  );
}
