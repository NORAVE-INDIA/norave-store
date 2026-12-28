"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useInView, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { type ReactNode, useRef } from "react";

import { lookAt, type Season, seasonFor, type SeasonLook } from "@/lib/season";
import { useGlow, useSeasonLook } from "@/lib/season-look";
import type { Side } from "@/lib/side/side";
import { useSide } from "@/lib/side/side-store";
import { cn } from "@/lib/utils";
import { duration, ease } from "@/v2/motion";

import { SeasonSwitch } from "./season-switch";

/** Pages where a shopper is doing or reading something: the footer stays the everyday one. */
const PLAIN = /^(\/v2|\/women)?\/(account|bag|journal|pages|orders|track|sign-in|contact)(\/|$)/;

/** Each leaf: where it falls from, its size, how long it takes, when it starts, its sway and its turn. */
const LEAVES = [
  { at: "left-[8%]", size: "h-2.5 w-3", lasts: 9, wait: 0, sway: 18, turn: 220 },
  { at: "left-[23%]", size: "size-1.5", lasts: 11, wait: 3.2, sway: -12, turn: -160 },
  { at: "left-[37%]", size: "h-3 w-4", lasts: 8, wait: 5.1, sway: 22, turn: 300 },
  { at: "left-[52%]", size: "h-1.5 w-2", lasts: 10, wait: 1.4, sway: -20, turn: 190 },
  { at: "left-[66%]", size: "h-2.5 w-3", lasts: 9.5, wait: 6.4, sway: 14, turn: -260 },
  { at: "left-[79%]", size: "size-2", lasts: 12, wait: 2.3, sway: -16, turn: 140 },
  { at: "left-[91%]", size: "h-3 w-3.5", lasts: 8.5, wait: 4.2, sway: -24, turn: -210 },
];

/**
 * The end of the page while a look runs (W4): the window's gold leaf comes to rest on a warm line, and the look's
 * closing words. On her side pearls come down to a strand of pearls, and for the New Year they rise from it.
 */
export function FootLight({ season: both, words: said }: { season: Season; words: Record<Side, Partial<Record<SeasonLook, ReactNode>>> }) {
  const path = usePathname() ?? "/";
  const side = useSide();
  const season = seasonFor(both, side);
  const words = said[side];
  const hers = side === "women";
  const look = useSeasonLook(lookAt(season, season.at));
  const fall = hers && look === "new_year" ? ["7.8rem", "0rem"] : ["0rem", "7.8rem"];
  const glow = useGlow("any");
  const still = useReducedMotion() ?? false;
  const floor = useRef<HTMLDivElement>(null);
  const seen = useInView(floor);
  const shown = look !== "off" && Boolean(words[look]) && !PLAIN.test(path);
  // It folds away when the look ends, quicker than it came, and the leaf fades when the lights are switched off.
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        {shown ? (
          <m.div
            key="foot"
            // Clipped only while it folds: the leaf falls from the space above it, so the line can sit close to the page.
            initial={{ opacity: 0, height: 0, overflow: "hidden" }}
            animate={{ opacity: 1, height: "auto", transition: { duration: duration.sheetIn, ease: ease.out }, transitionEnd: { overflow: "visible" } }}
            exit={{ opacity: 0, height: 0, overflow: "hidden", transition: { duration: duration.sheetOut, ease: ease.inOut } }}
          >
            <div className="grid justify-items-center gap-7 pb-14 md:pb-20">
              <div ref={floor} aria-hidden className="relative h-14 w-full max-w-3xl md:h-16">
                <AnimatePresence>
                  {glow && !glow.quiet && !still && seen ? (
                    <m.div key={`${side} ${look}`} className="absolute inset-0" exit={{ opacity: 0, transition: { duration: duration.sheetOut, ease: ease.inOut } }}>
                      {LEAVES.map((l) => (
                        <m.span
                          key={l.at}
                          initial={{ opacity: 0, y: 0 }}
                          animate={{ opacity: [0, 1, 1, 0.9, 0], y: fall, x: [0, l.sway, 0], ...(hers ? {} : { rotate: [0, l.turn], rotateX: [0, l.turn * 2] }) }}
                          transition={{ duration: l.lasts, delay: l.wait, repeat: Infinity, ease: "linear", opacity: { duration: l.lasts, delay: l.wait, repeat: Infinity, times: [0, 0.12, 0.85, 0.95, 1] } }}
                          className={cn("absolute bottom-[7.8rem]", l.at, l.size, hers ? "season-pearl" : "season-leaf")}
                        />
                      ))}
                    </m.div>
                  ) : null}
                </AnimatePresence>
                <span className={cn("absolute inset-x-0 bottom-0", !glow ? "h-px bg-border" : hers ? "season-pearls [mask-image:linear-gradient(90deg,transparent,#000_22%,#000_78%,transparent)]" : "season-floor h-px")} />
              </div>
              <SeasonSwitch key={side} season={season} words={words} className="max-w-[24ch] text-center font-luxe text-2xl leading-snug font-light text-balance text-foreground md:max-w-none md:text-3xl" />
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
