"use client";

import { domAnimation, LazyMotion, m, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef } from "react";

import { RIBBON } from "./ribbon";

/** The reading plate. The satin bookmark comes down beside the words as they are read, so it says how much is left; for less motion it hangs there whole. */
export function ReadingRibbon({ children }: { children: React.ReactNode }) {
  const words = useRef<HTMLDivElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: words, offset: ["start 0.8", "end 0.7"] });
  const read = useSpring(scrollYProgress, { stiffness: 140, damping: 30 });
  const y = useTransform(read, [0, 1], ["-82%", "0%"]);
  return (
    <LazyMotion features={domAnimation}>
      <div className="relative mx-auto w-full max-w-3xl rounded-[1.8rem] bg-(--plate-solid) py-10 pr-6 pl-16 md:px-20 md:py-16">
        <div aria-hidden className="absolute inset-y-0 left-4 w-7 overflow-hidden md:left-6 md:w-9">
          <m.img src={RIBBON.src} alt="" style={still ? undefined : { y }} className="h-full w-full object-fill" />
        </div>
        <div ref={words} className="grid gap-10">
          {children}
        </div>
      </div>
    </LazyMotion>
  );
}
