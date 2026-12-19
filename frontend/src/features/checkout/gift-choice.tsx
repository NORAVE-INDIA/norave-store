"use client";

import { Gift } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef } from "react";

import { FIELD_LABEL } from "@/components/shared/solid-button";
import { cleanWords } from "@/lib/clean-words";
import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** What the card holds, as the store API allows (U7). */
export const GIFT_NOTE = { letters: 200, lines: 4 } as const;

/** A note as the store keeps it, so the counts and Pay's key match what the store saves. */
export const cleanGiftNote = cleanWords;

/** A note's letters and lines as the store counts them. */
export function giftNoteSize(note: string): { letters: number; lines: number } {
  const text = cleanGiftNote(note);
  return { letters: [...text].length, lines: text ? text.split("\n").length : 0 };
}

/** The note fits the card. */
export const giftNoteFits = (note: string) => {
  const { letters, lines } = giftNoteSize(note);
  return letters <= GIFT_NOTE.letters && lines <= GIFT_NOTE.lines;
};

/**
 * This is a gift (U7), in checkout's Pay step: a switch with the gift mark. On, it opens a note for the card and the
 * line from Mission Control's checkout words saying the parcel carries no prices.
 */
export function GiftChoice({
  gift,
  note,
  line,
  disabled,
  onGift,
  onNote,
}: {
  gift: boolean;
  note: string;
  line: string;
  disabled?: boolean;
  onGift: (on: boolean) => void;
  onNote: (note: string) => void;
}) {
  const still = useReducedMotion();
  const label = useId();
  const field = useId();
  const count = useId();
  const size = giftNoteSize(note);
  const over = size.letters > GIFT_NOTE.letters || size.lines > GIFT_NOTE.lines;
  // Pay waits while the note is too long, so the reason comes into sight (above a phone's Pay bar) the moment it is.
  const reason = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (over) reason.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [over, still]);
  return (
    <LazyMotion features={domAnimation}>
      <div className="flex flex-col">
        <button
          type="button"
          role="switch"
          aria-checked={gift}
          aria-labelledby={label}
          disabled={disabled}
          onClick={() => onGift(!gift)}
          className="flex min-h-11 items-center justify-between gap-4 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:opacity-60"
        >
          <span id={label} className="flex items-center gap-2.5 text-base text-foreground">
            <Gift aria-hidden strokeWidth={1.5} className="size-4" />
            This is a gift
          </span>
          <span
            aria-hidden
            className={cn(
              "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-(--duration-base) motion-reduce:transition-none",
              gift ? "border-foreground bg-foreground" : "border-border-strong bg-transparent",
            )}
          >
            <m.span
              initial={false}
              animate={{ x: gift ? 18 : 2 }}
              transition={{ duration: still ? 0 : duration.fast, ease }}
              className={cn("size-4 rounded-full", gift ? "bg-background" : "bg-foreground")}
            />
          </span>
        </button>
        <AnimatePresence initial={false}>
          {gift ? (
            <m.div
              key="gift"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto", transition: { duration: still ? 0 : duration.base, ease } }}
              exit={{ opacity: 0, height: 0, transition: { duration: still ? 0 : duration.fast, ease } }}
              className="overflow-hidden"
            >
              <div className="flex flex-col gap-2 pt-3">
                <label htmlFor={field} className={FIELD_LABEL}>
                  A note for the card, if you like
                </label>
                <textarea
                  id={field}
                  dir="auto"
                  value={note}
                  onChange={(e) => onNote(e.target.value)}
                  disabled={disabled}
                  rows={3}
                  maxLength={GIFT_NOTE.letters * 2}
                  aria-describedby={count}
                  aria-invalid={over}
                  placeholder="Happy birthday. Wear it well."
                  className="min-h-24 w-full resize-y border border-border bg-transparent p-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:outline-none v2:rounded-inner"
                />
                <p ref={reason} id={count} className={cn("scroll-mb-4 text-sm tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>
                  {size.lines > GIFT_NOTE.lines
                    ? `${size.lines} lines, the card holds ${GIFT_NOTE.lines}`
                    : `${size.letters} of ${GIFT_NOTE.letters} letters`}
                </p>
                {line ? <p className="text-sm text-pretty text-muted-foreground">{line}</p> : null}
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}
