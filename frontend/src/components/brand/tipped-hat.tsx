"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import Image from "next/image";

import { ease } from "@/lib/motion";

/** The ink drawing of the hat, the same picture the home page opens with. */
const INK = { src: "/brand/hat-ink.webp", width: 1248, height: 1338 } as const;
/** Degrees: the hat rests tipped over onto its brim. */
const REST = -21;

/** The hat drawing, knocked over: it tips onto its brim once and rests there. Already resting for people who ask for less motion. */
export function TippedHat() {
  const still = useReducedMotion() ?? false;
  return (
    <LazyMotion features={domAnimation}>
      <div aria-hidden className="flex w-[min(14rem,52vw)] flex-col items-center">
        <m.div
          className="w-full"
          style={{ originX: 0.16, originY: 0.94 }}
          initial={still ? false : { rotate: 0, opacity: 0 }}
          animate={{ rotate: REST, opacity: 1 }}
          transition={{ rotate: { type: "spring", duration: 1.2, bounce: 0.22, delay: 0.3 }, opacity: { duration: 0.4, ease } }}
        >
          <Image src={INK.src} alt="" width={INK.width} height={INK.height} priority unoptimized className="h-auto w-full dark:invert" />
        </m.div>
        <span className="-mt-[2%] block h-px w-[135%] bg-border-strong" />
      </div>
    </LazyMotion>
  );
}
