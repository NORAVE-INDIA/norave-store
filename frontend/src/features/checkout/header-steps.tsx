"use client";

import { useEffect, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";
import { LABEL } from "@/v2/look";

export type HeaderStage = "you" | "address" | "pay";

/** Checkout's three steps as the new store names them. */
const CHECKOUT_STEPS: readonly { id: HeaderStage; title: string }[] = [
  { id: "you", title: "You" },
  { id: "address", title: "Address" },
  { id: "pay", title: "Pay" },
];
/** What the header's step row shows: the open step, and on checkout itself a way to open another. */
export type HeaderSteps = { stage: HeaderStage; go?: (to: HeaderStage) => void; busy?: boolean };

// The page sets the steps and the header, a sibling in the layout, reads them.
let shown: HeaderSteps | null = null;
const listeners = new Set<() => void>();
const subscribe = (on: () => void) => {
  listeners.add(on);
  return () => {
    listeners.delete(on);
  };
};
const set = (next: HeaderSteps | null) => {
  shown = next;
  listeners.forEach((on) => on());
};

/** Puts checkout's steps in the header in place of the menu while this page is open (checkout, and sign in from it);
 * null leaves the menu. */
export function useStepsInHeader(steps: HeaderSteps | null) {
  const stage = steps?.stage;
  const go = steps?.go;
  const busy = steps?.busy;
  useEffect(() => {
    set(stage ? { stage, go, busy } : null);
  }, [stage, go, busy]);
  useEffect(() => () => set(null), []);
}

/** The steps the header shows, or null for the menu. Checkout shows them from the first paint, before it has said which. */
export function useHeaderSteps(path: string): HeaderSteps | null {
  const now = useSyncExternalStore(subscribe, () => shown, () => null);
  return now ?? (path === "/checkout" ? { stage: "address" } : null);
}

/**
 * Checkout's steps in the header row the menu words sit in, the same lettering (owner, 19 Dec 2026), so they stay in
 * sight however far the page is scrolled. The open step is underlined in the highlight like the page open now; on
 * checkout each step is a button, elsewhere they only say where the shopper is.
 */
export function HeaderStepRow({ steps }: { steps: HeaderSteps }) {
  const tap = Boolean(steps.go);
  return (
    <ol aria-label="Checkout steps" className="flex gap-6 px-(--gutter) md:justify-center md:gap-10 lg:gap-14">
      {CHECKOUT_STEPS.map((st, i) => {
        const now = steps.stage === st.id;
        const label = (
          <>
            <span className="mr-2 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
            {st.title}
            <span
              aria-hidden
              className={cn(
                "absolute inset-x-0 bottom-0 h-0.5 origin-center rounded-full transition-transform duration-200 ease-snap",
                now ? "bg-highlight" : "scale-x-0 bg-foreground",
                !now && tap && "group-hover:scale-x-100 group-focus-visible:scale-x-100 group-disabled:scale-x-0",
              )}
            />
          </>
        );
        const look = cn(LABEL, "group relative inline-flex min-h-11 items-center transition-colors duration-200", now ? "text-foreground" : "text-muted-foreground");
        return (
          <li key={st.id} className="flex-none">
            {tap ? (
              <button
                type="button"
                aria-current={now ? "step" : undefined}
                disabled={steps.busy && !now}
                onClick={() => steps.go?.(st.id)}
                className={cn(look, "outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:hover:text-muted-foreground")}
              >
                {label}
              </button>
            ) : (
              <span aria-current={now ? "step" : undefined} className={look}>
                {label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
