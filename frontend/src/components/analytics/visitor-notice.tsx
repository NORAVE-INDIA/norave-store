"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { COOKIE } from "@/lib/analytics/ids";
import { track } from "@/lib/analytics/track";
import { duration, ease } from "@/lib/motion";

/** The words shown when Mission Control has published none. */
export const NOTICE_DEFAULTS = {
  text: "We count visits to make this store better. Allow us to remember this device, or count today only.",
  allow: "Allow",
  day: "Only today",
} as const;

/** It waits for the page to settle first, so it never fights the opening of the home page. */
const WAIT_MS = 1400;

const BUTTON =
  "tracking-label inline-flex min-h-11 items-center justify-center px-5 text-[0.7rem] uppercase transition-[color,background-color,scale] duration-(--duration-fast) active:scale-[0.97] disabled:opacity-50";

function answered(): boolean {
  return document.cookie.split("; ").some((c) => c.startsWith(`${COOKIE.choice}=`));
}

type Props = {
  /** The notice words from Mission Control, already rendered from Markdown on the server. */
  children: React.ReactNode;
  allow: string;
  day: string;
};

/**
 * The first visit's notice, at the foot of the screen: everyone is counted for the day, and only a shopper who
 * allows it is remembered across visits. Once answered it never comes back on this device.
 */
export function VisitorNotice({ children, allow, day }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const still = useReducedMotion() ?? false;

  useEffect(() => {
    if (answered()) return;
    const t = window.setTimeout(() => setOpen(true), WAIT_MS);
    return () => window.clearTimeout(t);
  }, []);

  const choose = async (choice: "all" | "day") => {
    setBusy(true);
    try {
      await fetch("/api/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ choice }) });
    } catch {
      // Not saved: the notice simply asks again on the next visit.
    }
    track("notice", { choice });
    setOpen(false);
  };

  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {open ? (
          <m.aside
            aria-label="Counting visits"
            initial={still ? { opacity: 0 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: still ? 0 : 8, transition: { duration: duration.fast } }}
            transition={{ duration: duration.base, ease }}
            className="fixed inset-x-0 bottom-0 z-50 px-(--gutter) pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <div className="mx-auto flex max-w-2xl flex-col gap-4 border border-border bg-background p-5 sm:flex-row sm:items-center sm:gap-6">
              <div className="flex-1 text-sm leading-relaxed text-pretty text-foreground">{children}</div>
              <div className="flex shrink-0 gap-2">
                <button type="button" disabled={busy} onClick={() => void choose("day")} className={`${BUTTON} border border-border-strong text-foreground hover:border-foreground`}>
                  {day.trim() || NOTICE_DEFAULTS.day}
                </button>
                <button type="button" disabled={busy} onClick={() => void choose("all")} className={`${BUTTON} bg-foreground text-background`}>
                  {allow.trim() || NOTICE_DEFAULTS.allow}
                </button>
              </div>
            </div>
          </m.aside>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
