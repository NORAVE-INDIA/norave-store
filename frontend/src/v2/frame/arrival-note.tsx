"use client";

import { Ticket, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { forgetArrival, readArrival } from "@/lib/api/code";
import { bagSchema } from "@/lib/api/bag";
import { cn } from "@/lib/utils";

import { duration, ease } from "../motion";

/** How long the line stays before it leaves by itself. */
const SHOWN_MS = 6000;

/** What the line says for the bag's answer on a code: it came with them, why it gives nothing, or nothing to say. */
export function arrivalWords(code: string, bag: { code: string; code_tried: string; code_problem: string; code_keep: boolean }, said: string): string {
  if (bag.code_tried !== code && bag.code !== code) return "";
  if (bag.code_problem) return bag.code_problem;
  return bag.code === code || bag.code_keep ? `${code} ${said}` : "";
}

/**
 * The line a shopper sees once when they arrive through a link with a code (9 Dec 2026): "WALK10 is with you, and comes
 * off at checkout", or in plain words why the code gives nothing. It rises above the dock, leaves by itself after a few
 * seconds or at a tap, and is read out politely. Its words after the code are Mission Control's frame word.
 */
export function ArrivalNote({ said }: { said: string }) {
  const [words, setWords] = useState("");
  const reduce = useReducedMotion();
  useEffect(() => {
    const code = readArrival();
    if (!code) return;
    const ask = new AbortController();
    fetch("/api/bag", { signal: ask.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        // Forgotten only once the bag answered: a fetch cut short leaves it for the next read.
        forgetArrival();
        const bag = bagSchema.safeParse(json);
        if (bag.success) setWords(arrivalWords(code, bag.data, said));
      })
      .catch(() => {}); // the bag says it in full; this line is only a welcome
    return () => ask.abort();
  }, [said]);
  useEffect(() => {
    if (!words) return;
    const t = window.setTimeout(() => setWords(""), SHOWN_MS);
    return () => window.clearTimeout(t);
  }, [words]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(max(14px,env(safe-area-inset-bottom))+76px)] z-40 flex justify-center px-4 md:bottom-8">
      <AnimatePresence>
        {words ? (
          <motion.p
            data-no-app-card
            initial={{ opacity: 0, y: reduce ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : 8, transition: { duration: duration.sheetOut, ease: ease.out } }}
            transition={{ duration: duration.toast, ease: ease.out }}
            className={cn(
              "pointer-events-auto flex max-w-md items-center gap-3 rounded-full border border-border py-2 pr-2 pl-4 text-sm text-foreground shadow-lift",
              "bg-card/85 backdrop-blur-xl backdrop-saturate-150",
            )}
          >
            <Ticket aria-hidden strokeWidth={1.5} className="size-4 shrink-0" />
            <span className="min-w-0 text-pretty">{words}</span>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setWords("")}
              className="grid size-11 shrink-0 place-items-center rounded-full outline-none transition-transform duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X aria-hidden strokeWidth={1.5} className="size-4" />
            </button>
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
