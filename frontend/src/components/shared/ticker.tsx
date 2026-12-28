"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";

import { useAfterPaint } from "@/lib/use-after-paint";

import { cn } from "@/lib/utils";

type Props = {
  items: string[];
  className?: string;
  /** Seconds for one full pass. Longer is slower. */
  seconds?: number;
  /** The names' type, when a page sets its own (the new store's display face). */
  itemClassName?: string;
};

/** The band's content, drawn twice so the loop never shows a seam. */
function Row({ items, hidden, itemClassName }: { items: string[]; hidden?: boolean; itemClassName?: string }) {
  return (
    <ul aria-hidden={hidden} className="flex shrink-0 items-center">
      {items.map((item, i) => (
        <li key={i} className={cn("font-luxe flex items-center gap-8 pr-8 text-2xl font-light whitespace-nowrap text-ink sm:gap-12 sm:pr-12 sm:text-3xl", itemClassName)}>
          <span>{item}</span>
          <span aria-hidden data-lit className="season-diamond size-1.5 rotate-45 bg-ink" />
        </li>
      ))}
    </ul>
  );
}

/**
 * A slow band of names gliding past between two hairlines, the house's
 * window display. Pauses while the pointer rests on it, and stands still for
 * people who ask for less motion. A single name stands still, once, centred.
 */
export function Ticker({ items, className, seconds = 36, itemClassName }: Props) {
  // Reduced motion applies after the first paint, so the page always matches what the server sent.
  const reduced = useReducedMotion() ?? false;
  const still = useAfterPaint() && reduced;
  if (items.length === 0) return null;
  // One name looping would follow itself round the band; it stands still, once, in the middle instead.
  if (items.length === 1) {
    return (
      <div className={cn("border-y border-border py-5 sm:py-6", className)}>
        <p className={cn("font-luxe container-page text-center text-2xl font-light text-ink sm:text-3xl", itemClassName)}>{items[0]}</p>
      </div>
    );
  }
  return (
    <div className={cn("overflow-hidden border-y border-border py-5 sm:py-6", className)}>
      {still ? (
        <div className="container-page overflow-hidden">
          <Row items={items} itemClassName={itemClassName} />
        </div>
      ) : (
        <LazyMotion features={domAnimation}>
          <m.div
            className="flex w-max"
            animate={{ x: ["0%", "-50%"] }}
            transition={{ duration: seconds * Math.max(1, items.length / 6), ease: "linear", repeat: Infinity }}
          >
            <Row items={items} itemClassName={itemClassName} />
            <Row items={items} hidden itemClassName={itemClassName} />
          </m.div>
        </LazyMotion>
      )}
    </div>
  );
}
