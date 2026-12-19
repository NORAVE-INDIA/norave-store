"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";

import { piecesWord } from "@/features/bag/bag-drawer";
import { useBag } from "@/features/bag/bag-provider";
import { formatPrice } from "@/lib/format/price";
import { duration, ease } from "@/lib/motion";

import { CHECKOUT_STEPS, CheckoutStepPills } from "./checkout-steps";

const noChange = () => () => {};

/**
 * Above sign in and the welcome on the way to checkout (U1): checkout's steps with You open, and what the bag holds,
 * so the shopper knows they are already in checkout. The bag line fades in once the bag is read, and says nothing for
 * an empty bag. The bag is never read on the server and the header may have read it already, so the line waits until the
 * page is live in the browser, the way the bag page does, and the two drawings always match.
 */
export function CheckoutStart() {
  const read = useBag();
  const here = useSyncExternalStore(noChange, () => true, () => false);
  const bag = here ? read.data : undefined;
  const still = useReducedMotion();
  const count = bag?.count ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <CheckoutStepPills steps={CHECKOUT_STEPS} current="you" />
      <LazyMotion features={domAnimation}>
        <AnimatePresence initial={false}>
          {bag && count > 0 ? (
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
