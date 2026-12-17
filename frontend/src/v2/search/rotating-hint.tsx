"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

import { ease } from "../motion";

/**
 * The empty search field's lines (owner, 17 Dec 2026): the house of NORAVÉ welcoming the shopper and showing how to ask,
 * by voice, by name or by mood, never plain words. Each fits the field on a 360 wide phone, the narrowest the store is
 * made for. The first one is the welcome, and the one held still for less motion.
 */
export const HINTS = [
  "NORAVÉ welcomes you",
  "Speak, the house listens",
  "Ask NORAVÉ anything",
  "Describe your evening",
  "A boot, a brim, a belt",
  "Name a leather or a mood",
  "Tap the mic and speak",
  "NORAVÉ awaits you",
  "Say it as you dream it",
  "The house will find it",
  "NORAVÉ is listening",
  "Begin with a feeling",
  "At your service, always",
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
            // The house's name in its own serif capitals, as the wordmark writes it.
            <motion.span key={i} variants={WORD} className={cn("inline-block", word === "NORAVÉ" && "font-display tracking-[0.12em]")}>
              {i > 0 ? ` ${word}` : word}
            </motion.span>
          ))}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
