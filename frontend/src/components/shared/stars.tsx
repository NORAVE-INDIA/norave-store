"use client";

import { Star } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useId, useState } from "react";

import { duration, ease, springPop } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** What each star count means, read out with it and shown under the picker (Phase 8). */
export const STAR_WORDS = ["Poor", "Fair", "Good", "Very good", "Excellent"] as const;

/** The stars in words, for screen readers and the review list: "4 out of 5 stars". */
export function starsWords(n: number): string {
  return `${n} out of 5 ${n === 1 ? "star" : "stars"}`;
}

/** A review's stars as a quiet row of five, the count said in words for screen readers. */
export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span role="img" aria-label={starsWords(value)} className={cn("inline-flex items-center gap-0.5 text-ink", className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden strokeWidth={1.25} className={cn("size-3.5", n <= value ? "fill-current" : "opacity-40")} />
      ))}
    </span>
  );
}

/** Where the little burst at five stars flies, in degrees round the fifth star, and how far. */
const BURST = [0, 60, 120, 180, 240, 300];
const BURST_REACH = 24;
/** The pause between one star popping and the next. */
const STAR_STEP = 0.045;

/**
 * Choosing stars for a review: five buttons in a group, each named with its meaning ("4 stars, very good"); the
 * chosen meaning is shown under them. Arrow keys work as the browser gives radio buttons. With a mouse the stars
 * fill faintly up to the one pointed at and the meaning follows, so the choice is seen before it is made. Choosing
 * pops only the stars it newly fills, one after another (two stars, then the third: only the third; one, then the
 * fifth: the four new ones), a ring breathes out from the chosen one and reaching five ends in a small burst; the
 * meaning slides in. Stars already given (changing a review) show still. Reduced motion: only the fill changes.
 */
export function StarPicker({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  const name = useId();
  const still = useReducedMotion() ?? false;
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState(false);
  // The stars filled before this choice: only the ones after them pop, each its step after the last one filled.
  const [from, setFrom] = useState(value);
  const play = picked && !still;
  const step = (n: number) => Math.max(0, n - from - 1) * STAR_STEP;
  const shown = disabled ? value : (hover ?? value);
  const word = shown > 0 ? STAR_WORDS[shown - 1] : "Choose from one to five stars";
  return (
    <LazyMotion features={domAnimation}>
      <div className="flex flex-col gap-1">
        <div role="radiogroup" aria-label="Your stars" className="flex items-center" onPointerLeave={() => setHover(null)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse" && !disabled) setHover(n);
              }}
              className={cn("relative flex size-11 cursor-pointer items-center justify-center has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring", disabled && "pointer-events-none opacity-50")}
            >
              <input
                type="radio"
                name={name}
                value={n}
                checked={value === n}
                disabled={disabled}
                onChange={() => {
                  setPicked(true);
                  setFrom(value);
                  onChange(n);
                }}
                aria-label={`${n} ${n === 1 ? "star" : "stars"}, ${STAR_WORDS[n - 1].toLowerCase()}`}
                className="sr-only"
              />
              {play && n === value ? (
                <m.span
                  key={`ring-${value}`}
                  aria-hidden
                  className="pointer-events-none absolute inset-1.5 rounded-full border border-ink"
                  initial={{ scale: 0.6, opacity: 0.5 }}
                  animate={{ scale: 1.4, opacity: 0 }}
                  transition={{ duration: duration.slow, ease, delay: step(n) }}
                />
              ) : null}
              {play && n === 5 && value === 5
                ? BURST.map((deg) => (
                    <m.span
                      key={deg}
                      aria-hidden
                      className="pointer-events-none absolute top-1/2 left-1/2 -mt-0.5 -ml-0.5 size-1 rounded-full bg-ink"
                      initial={{ x: 0, y: 0, opacity: 0.9, scale: 1 }}
                      animate={{ x: Math.cos((deg * Math.PI) / 180) * BURST_REACH, y: Math.sin((deg * Math.PI) / 180) * BURST_REACH, opacity: 0, scale: 0.4 }}
                      transition={{ duration: duration.slow, ease, delay: step(5) + 0.08 }}
                    />
                  ))
                : null}
              {/* The key changes only when a star turns on or off, so a star that stays filled never pops again. */}
              <m.span
                key={n <= value ? "on" : "off"}
                className="flex"
                initial={play && n <= value ? { scale: 0.55, rotate: -14 } : false}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ ...springPop, delay: step(n) }}
              >
                <Star
                  aria-hidden
                  strokeWidth={1.25}
                  className={cn(
                    "size-7 text-ink transition-[fill,opacity] duration-(--duration-fast) motion-reduce:transition-none",
                    n <= shown && "fill-current",
                    hover !== null && n > value && n <= shown && "opacity-45",
                  )}
                />
              </m.span>
            </label>
          ))}
        </div>
        <p aria-hidden className="relative min-h-5 overflow-hidden text-sm text-muted-foreground">
          <AnimatePresence mode="popLayout" initial={false}>
            <m.span
              key={word}
              className="block"
              initial={still ? false : { opacity: 0, y: 8, filter: "blur(3px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={still ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, filter: "blur(3px)" }}
              transition={{ duration: duration.menu, ease }}
            >
              {word}
            </m.span>
          </AnimatePresence>
        </p>
      </div>
    </LazyMotion>
  );
}
