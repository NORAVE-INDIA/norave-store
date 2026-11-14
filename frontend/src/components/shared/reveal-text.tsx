"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { Fragment } from "react";

import type { Word } from "@/lib/markdown";
import { duration, ease, stagger } from "@/lib/motion";

import { WordRuns } from "./word-runs";

type Props = {
  /** Plain words, or a Mission Control line already split into words with their bold and italic parts. */
  text: string | Word[];
  as?: "h1" | "h2" | "p" | "span";
  className?: string;
  /** Seconds before the first word appears. */
  delay?: number;
  /** Wait until the words scroll into view before rising, for a heading that starts below the fold. */
  inView?: boolean;
};

/**
 * Words that rise out of a soft blur one after another, the slow opening of a
 * headline. The words are never transparent, so the server sends a headline the
 * browser can paint at once (a transparent headline would not count as painted). The text stays whole for screen readers, and appears at once for
 * people who ask for less motion.
 */
export function RevealText({ text, as: Tag = "p", className, delay = 0, inView = false }: Props) {
  const still = useReducedMotion() ?? false;
  const words: Word[] = typeof text === "string" ? text.split(/\s+/).filter(Boolean).map((w) => [{ text: w, strong: false, em: false }]) : text;
  const label = words.map((w) => w.map((r) => r.text).join("")).join(" ");
  if (still) {
    return (
      <Tag className={className}>
        {words.map((word, i) => (
          <Fragment key={i}>
            <WordRuns word={word} />
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </Tag>
    );
  }
  return (
    <LazyMotion features={domAnimation}>
      <Tag className={className} aria-label={label}>
        {words.map((word, i) => (
          <Fragment key={i}>
            <m.span
              aria-hidden
              className="inline-block will-change-[transform,filter]"
              initial={{ y: "0.45em", filter: "blur(8px)" }}
              {...(inView ? { whileInView: { y: 0, filter: "blur(0px)" }, viewport: { once: true, margin: "-10% 0px" } } : { animate: { y: 0, filter: "blur(0px)" } })}
              transition={{ duration: duration.reveal, ease, delay: delay + i * stagger.word }}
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
