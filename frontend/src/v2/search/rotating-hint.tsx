"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

import { ease } from "../motion";

/**
 * The empty search field's lines (owner, 17 Dec 2026): the house speaking, never a list of things or a question. Each
 * fits the field on a 360 wide phone, the narrowest the store is made for.
 */
export const HINTS = [
  "Leather with a memory",
  "Begin with a mood",
  "Made to be kept",
  "Describe the night ahead",
  "The finest hides await",
  "For quiet entrances",
  "From saddle to city",
  "Brims shaped by hand",
  "Every stitch, a story",
  "Heritage, cut anew",
  "Speak, the house listens",
  "For the long way home",
  "The piece that finds you",
  "Couture for the frontier",
  "Crafted for the horizon",
];
const EVERY_MS = 2800;

const LINE = {
  hidden: {},
  shown: { transition: { staggerChildren: 0.05 } },
  gone: { transition: { staggerChildren: 0.02 } },
};
// Each word rises out of a soft blur, as the home page's opening line does, and the old line blurs away above it.
const WORD = {
  hidden: { opacity: 0, y: "0.45em", filter: "blur(8px)" },
  shown: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.55, ease: ease.out } },
  gone: { opacity: 0, y: "-0.3em", filter: "blur(8px)", transition: { duration: 0.35, ease: ease.out } },
};

/**
 * Stands in for the empty search field's placeholder: a new line every few seconds. The field keeps its own spoken
 * name, so screen readers never hear the lines change. Less motion: the first line, still.
 */
export function RotatingHint({ className }: { className?: string }) {
  const still = useReducedMotion();
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = window.setInterval(() => setAt((i) => (i + 1) % HINTS.length), EVERY_MS);
    return () => window.clearInterval(timer);
  }, [still]);
  return (
    <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 overflow-hidden text-muted-foreground", className)}>
      <AnimatePresence initial={false}>
        <motion.span key={at} variants={LINE} initial="hidden" animate="shown" exit="gone" className="absolute inset-0 flex items-center whitespace-pre">
          {HINTS[at].split(" ").map((word, i) => (
            <motion.span key={i} variants={WORD} className="inline-block will-change-[transform,filter]">
              {i > 0 ? ` ${word}` : word}
            </motion.span>
          ))}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
