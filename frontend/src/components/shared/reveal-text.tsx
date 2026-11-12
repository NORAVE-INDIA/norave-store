"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { Fragment } from "react";

import { duration, ease, stagger } from "@/lib/motion";

type Props = {
  text: string;
  as?: "h1" | "h2" | "p" | "span";
  className?: string;
  /** Seconds before the first word appears. */
  delay?: number;
};

/**
 * Words that rise out of a soft blur one after another, the slow opening of a
 * headline. The text stays whole for screen readers, and appears at once for
 * people who ask for less motion.
 */
export function RevealText({ text, as: Tag = "p", className, delay = 0 }: Props) {
  const still = useReducedMotion() ?? false;
  const words = text.split(/\s+/).filter(Boolean);
  if (still) return <Tag className={className}>{text}</Tag>;
  return (
    <LazyMotion features={domAnimation}>
      <Tag className={className} aria-label={text}>
        {words.map((word, i) => (
          <Fragment key={i}>
            <m.span
              aria-hidden
              className="inline-block will-change-[transform,opacity,filter]"
              initial={{ opacity: 0, y: "0.45em", filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: duration.reveal, ease, delay: delay + i * stagger.word }}
            >
              {word}
            </m.span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </Tag>
    </LazyMotion>
  );
}
