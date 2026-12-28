"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { useHeaderSteps } from "@/features/checkout/header-steps";
import { useGlow } from "@/lib/season-look";
import { useSide } from "@/lib/side/side-store";
import { cn } from "@/lib/utils";
import { duration, ease } from "@/v2/motion";

/** How far down counts as read to the end. Browsers rarely land on exactly 1. */
const END = 0.985;

/** The season's thin line under the header (W4), on her side a string of small pearls: it grows from both edges as the page is read and meets under the diamond, which then lights. While the header is away it stays, along the top edge of the screen (with less movement asked for, it fades with the header). */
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
  // Pearls are uncovered one after another; a line can simply be stretched.
  const pearls = useSide() === "women";
  const covers = useTransform(read, (p) => (1 - p) * 100);
  const fromLeft = useTransform(covers, (c) => `inset(0 ${c}% 0 0)`);
  const fromRight = useTransform(covers, (c) => `inset(0 0 0 ${c}%)`);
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
      <m.span style={pearls ? { clipPath: fromLeft } : { scaleX: read }} className={cn("absolute left-0 w-1/2 origin-left", pearls ? "season-pearls -bottom-0.5" : "season-line inset-y-0")} />
      <m.span style={pearls ? { clipPath: fromRight } : { scaleX: read }} className={cn("absolute right-0 w-1/2 origin-right", pearls ? "season-pearls -bottom-0.5 bg-right" : "season-line inset-y-0")} />
    </m.span>
  );
}
