"use client";

import { ArrowDown } from "lucide-react";
import { animate, AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { duration, ease } from "../motion";

/** The rail's heading, whichever rail Mission Control shows (the trending rail or the clothing rail). */
const RAIL_HEADING = "#trending-heading, #clothing-rail-heading";

/**
 * The rail is drawn in the same render as the arrow and never changes after, so there is nothing to listen to.
 * shortcut: looked up once; if a rail ever streams in later, watch the page for it.
 */
const still = () => () => {};
const railHeading = () => document.querySelector<HTMLElement>(RAIL_HEADING);

/**
 * How far up from the foot of the screen the arrow reaches, in pixels: its bottom offset (above the dock on a phone,
 * with a notch's room) plus its own height. Kept beside the arrow's classes below, change them together.
 */
const BAND = { phone: 160, wide: 96 };

/** A long glide for a long way, never slow: about a second for a screen and a half. */
const glideSeconds = (distance: number) => Math.min(1.1, Math.max(0.6, Math.abs(distance) / 1600));

/** The glide under way, so a second tap takes over from it instead of running beside it. */
let stopGlide: (() => void) | undefined;

/** Glide the page so the rail stands right under the header; a wheel, a touch or a key takes over mid way. */
function glideToRail(heading: HTMLElement, reduce: boolean, byKey: boolean) {
  const rail = heading.closest("section");
  if (!rail) return;
  stopGlide?.();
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
  const glide = animate(window.scrollY, to, {
    duration: glideSeconds(to - window.scrollY),
    ease: ease.inOut,
    onUpdate: (y) => window.scrollTo({ top: y, behavior: "instant" }),
    onComplete: () => {
      letGo();
      arrive();
    },
  });
  function letGo() {
    hands.forEach((e) => window.removeEventListener(e, takeOver));
    if (stopGlide === takeOver) stopGlide = undefined;
  }
  function takeOver() {
    glide.stop();
    letGo();
  }
  stopGlide = takeOver;
  hands.forEach((e) => window.addEventListener(e, takeOver, { passive: true }));
}

/**
 * The round arrow down to the trending rail on the home page (owner, 8 Dec 2026). It stays put at the foot of the
 * screen, centred (above the dock on a phone), while the shopper reads the opening and scrolls, and leaves once the rail
 * comes into view; it comes back when they return above it. It never sits on the opening's own words: on a short screen
 * it waits until they have moved up past its spot. A tap glides the page to the rail; from the keyboard the focus
 * follows to the rail's heading. It is a link to the rail named by the rail's own heading from Mission Control, so it
 * needs no words of its own and reads as a way to that place, and it shows only when a rail is on the page. It is made
 * of the dock's own surface, so the words pass cleanly under it as they do under the dock. The arrow drifts gently to
 * invite the tap. Still for a shopper who asks for less motion, and the page then jumps instead of gliding.
 */
export function RailCue() {
  // The server draws nothing here, then the browser finds the rail's heading on the page.
  const heading = useSyncExternalStore(still, railHeading, () => null);
  const label = heading?.textContent?.trim() ?? "";
  const reduce = useReducedMotion() ?? false;
  const [ahead, setAhead] = useState(true);
  const [clear, setClear] = useState(true);

  // Two watches, both measured against the arrow's spot at the foot of the screen (above the dock on a phone):
  // - the rail's heading: the arrow shows while it is still below that spot (under the dock it is not yet seen), and
  //   leaves once it rises above it or has been scrolled past;
  // - the opening's words: on a short screen they reach the spot, and the arrow waits until they have moved up past it.
  useEffect(() => {
    if (!heading) return;
    const words = document.querySelector("[data-opening-words]");
    let watches: IntersectionObserver[] = [];
    let seenAs = "";
    const look = () => {
      // The arrow's spot: the foot of the screen up to its top edge, with room for a notch.
      const spot = matchMedia("(min-width: 48rem)").matches ? BAND.wide : BAND.phone;
      // A phone's address bar fires resize while scrolling without changing the screen or the spot that matter here.
      if (`${window.innerHeight}:${spot}` === seenAs) return;
      seenAs = `${window.innerHeight}:${spot}`;
      watches.forEach((w) => w.disconnect());
      const above = new IntersectionObserver(
        (seen) => {
          const e = seen.at(-1)!;
          setAhead(!e.isIntersecting && e.boundingClientRect.top > 0);
        },
        { rootMargin: `0px 0px ${-spot}px 0px` },
      );
      above.observe(heading);
      watches = [above];
      if (!words) return;
      const inSpot = new IntersectionObserver((seen) => setClear(!seen.at(-1)!.isIntersecting), { rootMargin: `${spot - window.innerHeight}px 0px 0px 0px` });
      inSpot.observe(words);
      watches.push(inSpot);
    };
    look();
    window.addEventListener("resize", look);
    return () => {
      window.removeEventListener("resize", look);
      watches.forEach((w) => w.disconnect());
    };
  }, [heading]);

  if (!heading || !label) return null;

  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {ahead && clear ? (
          <m.a
            key="cue"
            href={`#${heading.id}`}
            onClick={(e) => {
              e.preventDefault();
              glideToRail(heading, reduce, e.detail === 0);
            }}
            aria-label={label}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: duration.sheetIn, ease: ease.out } }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, transition: { duration: duration.sheetOut, ease: ease.out } }}
            className="fixed inset-x-0 bottom-[calc(max(14px,env(safe-area-inset-bottom))+4.75rem)] z-30 mx-auto grid size-12 place-items-center rounded-full border border-border bg-card/75 text-foreground shadow-lift backdrop-blur-xl backdrop-saturate-150 outline-none transition-transform duration-120 ease-snap active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring md:bottom-8 [@media(hover:hover)]:hover:-translate-y-0.5"
          >
            <m.span aria-hidden className="grid place-items-center" animate={reduce ? undefined : { y: [0, 5, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}>
              <ArrowDown strokeWidth={1.5} className="size-5" />
            </m.span>
          </m.a>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
