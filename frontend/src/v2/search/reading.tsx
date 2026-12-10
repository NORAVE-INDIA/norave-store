"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { ease } from "../motion";

/** What the search does while a sentence is read, said in order; it stays on the last line until the pieces come. */
const LINES = ["Reading your words", "Finding the piece", "Matching colour and size", "Gathering the pieces"];
const EVERY_MS = 1600;

/**
 * The line over the results' skeleton while a search is read (owner, 11 Dec 2026), after Kokonut UI's AI Text Loading
 * (MIT, kokonutui.com): a soft light passes across the words, and each next step rises in. In the theme's own ink and
 * headline face. Less motion: one still line. Screen readers hear "Searching" from the skeleton, not every step.
 */
export function SearchReading() {
  const still = useReducedMotion();
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = window.setInterval(() => setAt((i) => Math.min(i + 1, LINES.length - 1)), EVERY_MS);
    return () => window.clearInterval(timer);
  }, [still]);
  if (still) return <p aria-hidden className={LINE}>{LINES[0]}</p>;
  return (
    <div aria-hidden className="relative h-8 overflow-hidden">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={at}
          className={`${LINE} absolute inset-x-0 bg-[length:200%_100%] bg-gradient-to-r from-foreground via-muted-foreground/40 to-foreground bg-clip-text text-transparent`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, backgroundPosition: ["200% center", "-200% center"] }}
          exit={{ opacity: 0, y: -6 }}
          transition={{
            opacity: { duration: 0.25, ease: ease.out },
            y: { duration: 0.25, ease: ease.out },
            // A light passing over, steady like a progress bar.
            backgroundPosition: { duration: 2.4, ease: "linear", repeat: Infinity },
          }}
        >
          {LINES[at]}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

const LINE = "font-luxe text-xl leading-8 text-foreground";
