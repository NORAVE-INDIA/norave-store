"use client";

import { ArrowDown } from "lucide-react";
import { animate, AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { duration, ease } from "../motion";

/** The rail's heading, whichever rail Mission Control shows (the trending rail or the clothing rail). */
const RAIL_HEADING = "#trending-heading, #clothing-rail-heading";

/** The page never changes the rail's heading after it is drawn, so there is nothing to listen to. */
const still = () => () => {};
const railName = () => document.querySelector(RAIL_HEADING)?.textContent?.trim() ?? "";

/** A long glide for a long way, never slow: about a second for a screen and a half. */
const glideSeconds = (distance: number) => Math.min(1.1, Math.max(0.6, Math.abs(distance) / 1600));

/** Glide the page so the rail stands right under the header; a wheel, a touch or a key takes over mid way. */
function glideToRail(reduce: boolean, byKey: boolean) {
  const heading = document.querySelector<HTMLElement>(RAIL_HEADING);
  const rail = heading?.closest("section");
  if (!heading || !rail) return;
  const header = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
  const to = rail.getBoundingClientRect().top + window.scrollY - header;
  // Only a keyboard shopper needs the focus to follow; after a tap it would only draw a ring.
  const arrive = () => {
    if (!byKey) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };
  if (reduce) {
    window.scrollTo({ top: to, behavior: "instant" });
    arrive();
    return;
  }
  const hands = ["wheel", "touchstart", "keydown"] as const;
  const letGo = () => hands.forEach((e) => window.removeEventListener(e, takeOver));
  const glide = animate(window.scrollY, to, {
    duration: glideSeconds(to - window.scrollY),
    ease: ease.inOut,
    onUpdate: (y) => window.scrollTo({ top: y, behavior: "instant" }),
    onComplete: () => {
      letGo();
      arrive();
    },
  });
  function takeOver() {
    glide.stop();
    letGo();
  }
  hands.forEach((e) => window.addEventListener(e, takeOver, { passive: true }));
}

/**
 * The round arrow down to the trending rail on the home page (owner, 8 Dec 2026). It stays put at the foot of the
 * screen, centred (above the dock on a phone), while the shopper reads the opening and scrolls, and leaves once the rail
 * comes into view; it comes back when they return above it. A tap glides the page to the rail; from the keyboard the
 * focus follows to the rail's heading. Its spoken name is the rail's own heading from Mission Control, so it needs no
 * words of its own, and it shows only when a rail is on the page. The arrow drifts gently to invite the tap. Still for
 * a shopper who asks for less motion, and the page then jumps instead of gliding.
 */
export function RailCue() {
  // The server draws nothing here, then the browser reads the rail's heading off the page.
  const label = useSyncExternalStore(still, railName, () => "");
  const reduce = useReducedMotion() ?? false;
  const [ahead, setAhead] = useState(true);

  // Shown only while the rail is still below the screen: gone once it is in view or scrolled past.
  useEffect(() => {
    const rail = document.querySelector(RAIL_HEADING)?.closest("section");
    if (!rail) return;
    const watch = new IntersectionObserver(([e]) => setAhead(!e.isIntersecting && e.boundingClientRect.top > 0));
    watch.observe(rail);
    return () => watch.disconnect();
  }, []);

  if (!label) return null;

  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {ahead ? (
          <m.button
            key="cue"
            type="button"
            onClick={(e) => glideToRail(reduce, e.detail === 0)}
            aria-label={label}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: duration.sheetIn, ease: ease.out } }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, transition: { duration: duration.sheetOut, ease: ease.out } }}
            className="fixed inset-x-0 bottom-[calc(max(14px,env(safe-area-inset-bottom))+4.75rem)] z-30 mx-auto grid size-12 place-items-center rounded-full bg-(--glass) text-foreground shadow-[inset_0_0_0_1px_var(--glass-line)] backdrop-blur-xl outline-none transition-transform duration-120 ease-snap active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring md:bottom-8 [@media(hover:hover)]:hover:-translate-y-0.5"
          >
            <m.span aria-hidden className="grid place-items-center" animate={reduce ? undefined : { y: [0, 5, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}>
              <ArrowDown strokeWidth={1.5} className="size-5" />
            </m.span>
          </m.button>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
