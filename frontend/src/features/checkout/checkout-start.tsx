"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useSyncExternalStore } from "react";

import { piecesWord } from "@/features/bag/bag-drawer";
import { useBag } from "@/features/bag/bag-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice } from "@/lib/format/price";
import { duration, ease } from "@/lib/motion";

import { useStepsInHeader } from "./header-steps";
import { markSignInFromCheckout } from "./use-checkout-steps";

const noChange = () => () => {};
const YOU = { stage: "you" } as const;

/**
 * Above sign in and the welcome on the way to checkout (U1): checkout's steps in the header with You open, and what
 * the bag holds, so the shopper knows they are already in checkout. Until the bag is read a skeleton holds the line's place, so the
 * heading below never jumps, then the line fades in; an empty bag says nothing. The bag is never read on the server and
 * the header may have read it already, so the line waits until the page is live in the browser, the way the bag page
 * does, and the two drawings always match.
 */
export function CheckoutStart() {
  const read = useBag();
  // This page is checkout's You step, so checkout opens on You once the shopper is signed in.
  useEffect(markSignInFromCheckout, []);
  // Its steps sit in the header, as on checkout, You lit and the rest ahead.
  useStepsInHeader(YOU);
  const here = useSyncExternalStore(noChange, () => true, () => false);
  const bag = here ? read.data : undefined;
  const still = useReducedMotion();
  const count = bag?.count ?? 0;
  const loading = !here || read.isPending;
  return (
    <div className="flex flex-col gap-4">
      <LazyMotion features={domAnimation}>
        <AnimatePresence initial={false} mode="wait">
          {loading ? (
            <m.div key="wait" exit={{ opacity: 0, transition: { duration: duration.fast } }} className="flex h-5 items-center">
              <Skeleton className="h-3.5 w-44 rounded-full" />
            </m.div>
          ) : bag && count > 0 ? (
            <m.p
              key="bag"
              initial={{ opacity: 0, y: still ? 0 : 4 }}
              animate={{ opacity: 1, y: 0, transition: { duration: duration.base, ease } }}
              exit={{ opacity: 0, transition: { duration: duration.fast } }}
              className="text-sm text-muted-foreground"
            >
              Your bag: {piecesWord(count)}, <span className="tabular-nums text-foreground">{formatPrice(bag.total_paise)}</span>
            </m.p>
          ) : null}
        </AnimatePresence>
      </LazyMotion>
    </div>
  );
}
