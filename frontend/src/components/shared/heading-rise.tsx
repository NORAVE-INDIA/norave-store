"use client";

import { domAnimation, LazyMotion, m } from "motion/react";
import { Fragment, useEffect, useRef, useState } from "react";

import type { Word } from "@/lib/markdown";
import { duration, ease } from "@/lib/motion";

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
  /** Seconds before the first line rises. */
  delay?: number;
};

/** Seconds between one line and the next. */
const LINE = 0.11;

/**
 * A display heading that rises, line by line, out of a clip mask. It plays once, the first time it is seen. Each
 * line is found by measuring where the words wrapped, so a heading that wraps differently on a phone still rises
 * one line at a time. Only transform moves. Still for people who ask for less motion.
 */
export function HeadingRise({ text, as: Tag = "h2", className, id, immediate = false, delay = 0 }: Props) {
  const { ref, hidden } = useEnter<HTMLElement>(immediate);
  const words: Word[] = typeof text === "string" ? text.split(/\s+/).filter(Boolean).map((w) => [{ text: w, strong: false, em: false }]) : text;
  const marks = useRef<(HTMLSpanElement | null)[]>([]);
  const [lines, setLines] = useState<number[]>([]);

  useEffect(() => {
    const find = () => {
      let line = -1;
      let top = -Infinity;
      setLines(marks.current.map((el) => {
        const t = el?.offsetTop ?? 0;
        if (t > top + 2) {
          line += 1;
          top = t;
        }
        return Math.max(line, 0);
      }));
    };
    find();
    document.fonts?.ready.then(find);
  }, [words.length]);

  return (
    <LazyMotion features={domAnimation}>
      <Tag ref={ref as never} id={id} className={className}>
        {words.map((word, i) => (
          <Fragment key={i}>
            <span ref={(el) => { marks.current[i] = el; }} className="-my-[0.08em] inline-block overflow-hidden py-[0.08em] align-top">
              <m.span
                className="inline-block"
                initial={false}
                animate={{ y: hidden ? "112%" : "0%" }}
                transition={hidden ? { duration: 0 } : { duration: duration.reveal, ease, delay: delay + (lines[i] ?? 0) * LINE }}
              >
                <WordRuns word={word} />
              </m.span>
            </span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </Tag>
    </LazyMotion>
  );
}
