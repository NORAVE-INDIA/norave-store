"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { useHeaderSteps } from "@/features/checkout/header-steps";
import { useGlow } from "@/lib/season-look";
import { duration, ease } from "@/v2/motion";

/** How far down counts as read to the end. Browsers rarely land on exactly 1. */
const END = 0.985;

/** The season's thin line under the header (W4): it grows from both edges as the page is read and meets under the diamond, which then lights. While the header is away it stays, along the top edge of the screen (with less movement asked for, it fades with the header). */
export function ReadingLine() {
  const path = usePathname() ?? "/";
  const steps = useHeaderSteps(path);
  const lit = useGlow("header") !== null && steps === null;
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>{lit ? <Line path={path} /> : null}</AnimatePresence>
    </LazyMotion>
  );
}

function Line({ path }: { path: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { scrollY, scrollYProgress } = useScroll();
  // A page too short to scroll counts as read from the start, so nothing shows until it moves.
  const read = useTransform([scrollY, scrollYProgress], ([y, p]: number[]) => (y > 0 ? p : 0));
  useMotionValueEvent(read, "change", (p) => {
    if (p > END) ref.current?.closest("header")?.setAttribute("data-arrived", "");
  });
  // Once lit the diamond stays lit, until another page opens.
  useEffect(() => {
    const header = ref.current?.closest("header");
    return () => header?.removeAttribute("data-arrived");
  }, [path]);
  return (
    <m.span
      ref={ref}
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: duration.sheetIn, ease: ease.out } }}
      exit={{ opacity: 0, transition: { duration: duration.sheetOut, ease: ease.inOut } }}
      className="pointer-events-none absolute inset-x-0 -bottom-px h-px header-away:translate-y-px print:hidden"
    >
      <m.span style={{ scaleX: read }} className="season-line absolute inset-y-0 left-0 w-1/2 origin-left" />
      <m.span style={{ scaleX: read }} className="season-line absolute inset-y-0 right-0 w-1/2 origin-right" />
    </m.span>
  );
}
