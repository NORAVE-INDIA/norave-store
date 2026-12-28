"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useInView, useReducedMotion } from "motion/react";
import Image from "next/image";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { Place } from "@/lib/season";
import { useGlow } from "@/lib/season-look";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";
import { duration, ease } from "@/v2/motion";

import { type Cut, CUT, threads } from "./sewn";

/**
 * The small festive touches below her rail (W8, owner 29 Dec 2026), kept few so the rail stays the showpiece: pearls
 * sewn along the Lookbook's first photo with a bow in its dip, and a bow on what is worn in it. The charms on her cards
 * are styles (season-charm in styles/season.css). Each is only for the eye, arrives once as it is reached, and leaves
 * with the season.
 */
const BOW = { blush: "/brand/women/bow-blush.webp", turquoise: "/brand/women/bow-turquoise.webp" } as const;

function InSeason({ place, children }: { place: Place; children: ReactNode }) {
  const lit = useGlow(place) !== null;
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {lit ? (
          <m.span aria-hidden exit={{ opacity: 0, transition: { duration: duration.sheetOut, ease: ease.inOut } }} className="pointer-events-none absolute inset-0 z-10 print:hidden">
            {children}
          </m.span>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}

const REACHED = { once: true, margin: "0px 0px -12% 0px" } as const;

/** One bow, its knot where the class puts it. */
function Bow({ ribbon, className }: { ribbon: keyof typeof BOW; className: string }) {
  const still = useReducedMotion() ?? false;
  return (
    <m.span
      initial={{ opacity: 0, scale: still ? 1 : 0.9, rotate: still ? 0 : -8 }}
      whileInView={{ opacity: 1, scale: 1, rotate: 0, transition: { duration: 0.45, ease: ease.out } }}
      viewport={REACHED}
      className={cn("absolute h-0 origin-top-left", className)}
    >
      <Image src={BOW[ribbon]} alt="" width={325} height={312} unoptimized className="absolute top-0 left-0 w-full max-w-none -translate-x-[50.6%] -translate-y-[38%] drop-shadow-[0_2px_4px_rgb(60_20_50/0.35)]" />
    </m.span>
  );
}

/** How wide a pearl on the thread is, and its layers in parts of that: its shade, its body and the light on it. */
const PEARL = { computer: 7, phone: 5.5 };
const LAYERS = [
  { colour: "#a78fa2", width: 1, move: 0 },
  { colour: "#f0dfe5", width: 0.82, move: -0.06 },
  { colour: "#ffffff", width: 0.34, move: -0.17 },
];

/** Pearls strung along a photo's top edge from a bow in its dip. `cut` is its curve on a computer and on a phone. */
export function PearlTrim({ cut }: { cut: Record<"computer" | "phone", Cut> }) {
  return (
    <InSeason place="home">
      <Sewn cut={cut} />
    </InSeason>
  );
}

function Sewn({ cut }: { cut: Record<"computer" | "phone", Cut> }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const still = useReducedMotion() ?? false;
  const screen = useWide() ? "computer" : "phone";
  const shape = cut[screen];
  const pearl = PEARL[screen];
  // Asked of the photo's own box: pearls not yet uncovered have no size of their own to be seen by.
  const reached = useInView(ref, { once: true, amount: 0.15 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <span ref={ref} className="absolute inset-0">
      {size ? (
        <>
          <m.svg
            width={size.w}
            height={size.h}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`0 ${pearl * 1.09}`} // a pearl and a hair
            // Strung outwards from the bow, or simply there for someone who asked for less movement.
            initial={false}
            animate={still ? { opacity: reached ? 1 : 0 } : { clipPath: reached ? "inset(-12px -12px 0px -12px)" : "inset(-12px 50% 0px 50%)" }}
            transition={{ duration: 0.9, ease: ease.inOut, delay: 0.15 }}
            className="absolute inset-0 overflow-visible drop-shadow-[0_2px_3px_rgb(60_20_50/0.3)]"
          >
            {threads(shape, size.w, size.h).map((d) =>
              LAYERS.map((l) => <path key={`${d} ${l.colour}`} d={d} stroke={l.colour} strokeWidth={l.width * pearl} transform={`translate(${l.move * pearl} ${l.move * pearl})`} />),
            )}
          </m.svg>
          <span className="absolute left-1/2 size-0" style={{ top: CUT[shape].dip * size.h }} /* the dip, which follows the photo's own height */>
            <Bow ribbon="turquoise" className="w-11 md:w-16" />
          </span>
        </>
      ) : null}
    </span>
  );
}

/** A bow on the corner of the plate that lists what she wears, like a present. */
export function PlateBow() {
  return (
    <InSeason place="home">
      <Bow ribbon="blush" className="-top-1.5 -right-5 w-10 md:-right-6 md:w-12" />
    </InSeason>
  );
}

/** A bow in the dip of a small photo in her shop. */
export function DipBow() {
  return (
    <InSeason place="product">
      <Bow ribbon="blush" className="top-[7%] left-1/2 w-10 md:w-13" />
    </InSeason>
  );
}
