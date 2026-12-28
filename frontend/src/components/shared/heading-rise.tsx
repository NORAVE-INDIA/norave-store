"use client";

import { domAnimation, LazyMotion, m } from "motion/react";
import { Fragment } from "react";

import type { Word } from "@/lib/markdown";
import { duration, ease, stagger } from "@/lib/motion";

import { useEnter } from "./use-enter";
import { WordRuns } from "./word-runs";

type Props = {
  /** Plain words, or a Mission Control line already split into words with their bold and italic parts. */
  text: string | Word[];
  as?: "h1" | "h2" | "h3" | "p";
  className?: string;
  id?: string;
  /** Plays as soon as the page is ready, for the heading that opens a page. Otherwise it waits to scroll into view. */
  immediate?: boolean;
  /** Seconds before the first word rises. */
  delay?: number;
};

/**
 * A display heading whose words rise out of a soft blur one after another, the slow opening of a headline. This is
 * the look the owner chose (2026-11-15), brought back after the redesign had tried a clip mask. It plays once, the
 * first time it is seen. The words are never transparent, so the server sends a headline the browser can paint at
 * once, and the text stays whole for screen readers. Still for people who ask for less motion, and in the new store,
 * where the page's own styles keep it sharp from the first paint: waiting for the script left it blurred for seconds on
 * a slow connection.
 */
export function HeadingRise({ text, as: Tag = "h2", className, id, immediate = false, delay = 0 }: Props) {
  const { ref, hidden, still } = useEnter<HTMLElement>(immediate);
  const words: Word[] = typeof text === "string" ? text.split(/\s+/).filter(Boolean).map((w) => [{ text: w, strong: false, em: false }]) : text;

  return (
    <LazyMotion features={domAnimation}>
      <Tag ref={ref as never} id={id} className={className}>
        {words.map((word, i) => (
          <Fragment key={i}>
            <m.span
              className="inline-block will-change-[transform,filter] v2:transform-none! v2:filter-none! v2:will-change-auto"
              initial={false}
              animate={hidden ? { y: "0.45em", filter: "blur(8px)" } : { y: 0, filter: "blur(0px)" }}
              transition={hidden || still ? { duration: 0 } : { duration: duration.reveal, ease, delay: delay + i * stagger.word }}
            >
              <WordRuns word={word} />
            </m.span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </Tag>
    </LazyMotion>
  );
}
