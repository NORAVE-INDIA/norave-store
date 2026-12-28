"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from "motion/react";
import Image from "next/image";
import { useEffect, useState } from "react";

import { type Season, seasonFor } from "@/lib/season";
import { useGlow } from "@/lib/season-look";
import type { Side } from "@/lib/side/side";
import { useSide } from "@/lib/side/side-store";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { ease } from "../motion";

/** How long each of the ribbon's words stays. */
const STAYS_MS = 3400;
/** The letters that fit on the ribbon before its bow, on a phone, on a computer, and there beside Men and Women. */
const FITS = { phone: 15, computer: 24, beside: 15 };

/** The ribbon's greetings (with / between them) as it shows them, one after another: one too long for it is told a few words at a time. */
export function ribbonWords(lines: string, fits: number): string[] {
  return lines.split("/").flatMap((line) => {
    const out: string[] = [];
    for (const word of line.trim().split(/\s+/).filter(Boolean)) {
      const last = out.length - 1;
      if (last >= 0 && out[last].length + 1 + word.length <= fits) out[last] += ` ${word}`;
      else out.push(word);
    }
    return out;
  });
}

/** Each glint off the bow: where it starts from the knot, how far it falls and drifts, how long it takes and when. */
const GLINTS = [
  { from: "-left-3 top-1", fall: 26, drift: -6, lasts: 2.6, wait: 0 },
  { from: "left-2 top-2", fall: 34, drift: 5, lasts: 3.1, wait: 0.9 },
  { from: "-left-1 top-3", fall: 30, drift: -3, lasts: 2.8, wait: 1.7 },
  { from: "left-4 top-0", fall: 28, drift: 8, lasts: 3.3, wait: 2.4 },
  { from: "-left-5 top-2", fall: 22, drift: -9, lasts: 2.9, wait: 3.2 },
  { from: "left-0.5 top-4", fall: 36, drift: 2, lasts: 3.4, wait: 4.1 },
];

/** The bow each side's ribbon is tied in, cut from its own photograph. */
const BOW: Record<Side, string> = { men: "/brand/season/bow.webp", women: "/brand/women/bow-blush.webp" };

/**
 * The season's ribbon on every page (W4, owner 26 Dec 2026): red satin laid across the header's top left corner and
 * tied in the bow of the house's films. Its words change, light runs along it, gold comes off the bow, and the bow
 * swings when the page is scrolled. It lies under the header's buttons and words, so it is never in the way. Quiet, or a
 * shopper who asked for less movement, keeps the ribbon and its changing words and nothing else moves. Hers is satin in
 * her two colours, edged with pearls, with her own words and bow; crossing over changes one for the other. `beside`: Men and
 * Women stand on its lower end, so on a computer its words and bow sit further up.
 */
export function SeasonRibbon({ season, beside = false }: { season: Season; beside?: boolean }) {
  const glow = useGlow("header");
  const side = useSide();
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>{glow ? <Ribbon key={side} bow={BOW[side]} lines={seasonFor(season, side).words[glow.look].ribbon} quiet={glow.quiet} beside={beside} /> : null}</AnimatePresence>
    </LazyMotion>
  );
}

function Ribbon({ lines, bow, quiet, beside }: { lines: string; bow: string; quiet: boolean; beside: boolean }) {
  const wide = useWide();
  const still = (useReducedMotion() ?? false) || quiet;
  const says = ribbonWords(lines, wide ? (beside ? FITS.beside : FITS.computer) : FITS.phone);
  const [turn, setTurn] = useState(0);
  const many = says.length > 1;
  useEffect(() => {
    if (!many) return;
    const timer = setInterval(() => setTurn((n) => n + 1), STAYS_MS);
    return () => clearInterval(timer);
  }, [many]);
  const at = says.length > 0 ? turn % says.length : 0;

  // The bow swings against the way the page moves, and comes to rest like a thing on a thread.
  const { scrollY } = useScroll();
  const lean = useSpring(useTransform(useVelocity(scrollY), [-2600, 2600], [11, -11], { clamp: true }), { stiffness: 110, damping: 9, mass: 0.6 });

  return (
    <m.div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 print:hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.3, ease: ease.out } }}
      exit={{ opacity: 0, transition: { duration: 0.25, ease: ease.inOut } }}
    >
      {/* The ribbon's own line: along the top edge on a phone, up across the corner on a computer, where it runs on past the screen's edge so no cut end shows in the corner. Any steeper and it touches the search button. */}
      <div className="absolute top-2.5 left-0 h-0 w-[7.375rem] origin-left md:top-32 md:w-[26rem] md:-rotate-[20deg]">
        <m.div
          className="season-satin absolute right-0 left-0 -top-[0.4375rem] h-3.5 overflow-hidden md:-top-3 md:-left-10 md:h-6"
          initial={still ? false : { clipPath: "inset(0 100% 0 0)" }}
          animate={{ clipPath: "inset(0 0% 0 0)", transition: { duration: 0.7, ease: ease.out } }}
        >
          {still ? null : (
            <m.span
              className="season-satin-sheen absolute inset-y-0 left-0 w-1/5"
              initial={{ x: "-120%" }}
              animate={{ x: "620%" }}
              transition={{ duration: 2.4, ease: "easeInOut", repeat: Infinity, repeatDelay: 4.6, delay: 1.2 }}
            />
          )}
          <span className={cn("season-satin-words absolute inset-y-0 left-2 flex items-center font-body text-[0.5rem] font-semibold tracking-[0.1em] whitespace-nowrap uppercase md:text-[0.625rem]", beside ? "md:left-41 md:tracking-[0.16em]" : "md:left-15 md:tracking-[0.22em]")}>
            <AnimatePresence mode="wait" initial={false}>
              <m.span
                key={`${at} ${says[at]}`} // the words too, so a new look's greeting arrives like any other
                initial={{ opacity: 0, y: still ? 0 : 5 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.45, ease: ease.out } }}
                exit={{ opacity: 0, y: still ? 0 : -4, transition: { duration: 0.22, ease: ease.inOut } }}
              >
                {says[at]}
              </m.span>
            </AnimatePresence>
          </span>
        </m.div>
        {/* The knot's place on the ribbon. The bow hangs upright from it, whatever way the ribbon runs. */}
        <div className={cn("absolute top-0 left-[7.375rem] size-0 md:rotate-[20deg]", beside ? "md:left-[17.75rem]" : "md:left-[14.75rem]")}>
          <m.div
            className="size-0"
            style={still ? undefined : { rotate: lean }} // the page's own speed, which no class can hold
            initial={{ opacity: 0, scale: still ? 1 : 0.9 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.45, ease: ease.out, delay: 0.45 } }}
          >
            <Image src={bow} alt="" width={325} height={312} unoptimized className="absolute top-0 left-0 w-7 max-w-none -translate-x-[50.6%] -translate-y-[38%] drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)] md:w-15" />
            {still
              ? null
              : GLINTS.map((g) => (
                  <m.span
                    key={g.wait}
                    className={`season-glint absolute size-[0.1875rem] rounded-full ${g.from}`}
                    initial={{ opacity: 0, y: 0, x: 0, scale: 0.6 }}
                    animate={{ opacity: [0, 1, 0.9, 0], y: g.fall, x: g.drift, scale: [0.6, 1, 0.5] }}
                    transition={{ duration: g.lasts, delay: g.wait, repeat: Infinity, repeatDelay: 2.2, ease: "easeIn", opacity: { duration: g.lasts, delay: g.wait, repeat: Infinity, repeatDelay: 2.2, times: [0, 0.15, 0.7, 1] } }}
                  />
                ))}
          </m.div>
        </div>
      </div>
    </m.div>
  );
}
