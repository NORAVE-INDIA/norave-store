"use client";

import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import { type ReactNode, useState } from "react";

import { lookAt, type Season } from "@/lib/season";
import { type ShownLook, useSeasonLook } from "@/lib/season-look";
import { duration, ease } from "@/v2/motion";

/**
 * The opening's words for each look (W3), drawn on the server and swapped here when the look changes: the old ones fade
 * away, then the new headline rises as a headline always does. A look without words of its own keeps the everyday ones.
 */
export function SeasonSwitch({ season, words, className }: { season: Season; words: Partial<Record<ShownLook, ReactNode>>; className?: string }) {
  const look = useSeasonLook(lookAt(season, season.at));
  // The words the page opened with are there at once, so the headline is never held back.
  const [first] = useState(look);
  return (
    <LazyMotion features={domAnimation}>
      <div className={className}>
        <AnimatePresence mode="wait">
          <m.div
            key={look}
            initial={look === first ? false : { opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: duration.sheetIn, ease: ease.out } }}
            exit={{ opacity: 0, transition: { duration: duration.sheetOut, ease: ease.inOut } }}
          >
            {words[look] ?? words.off}
          </m.div>
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}
