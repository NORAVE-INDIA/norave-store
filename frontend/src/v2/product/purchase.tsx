"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";

import { Plain, type PurchaseDress, ProductPurchase } from "@/features/products/product-purchase";

import { Price } from "../kit/price";
import { duration, ease } from "../motion";

/** The kit price, larger, with the line that says tax is in it. */
function V2Price({ paise, mrp }: { paise: number; mrp: number | null }) {
  return (
    <div className="grid gap-1">
      <Price paise={paise} mrp={mrp} className="text-2xl" />
      <p className="text-xs text-muted-foreground">Inclusive of all taxes</p>
    </div>
  );
}

/**
 * The button that adds to the bag, and a copy of it held at the foot of a phone screen, just above the dock, while the
 * button itself is out of view (above or below). On a computer the details column already stays in view.
 */
export function PinnedAction({ children }: { children: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const still = useReducedMotion() ?? false;
  useEffect(() => {
    const el = own.current;
    if (!el) return;
    // The newest entry wins: a busy page can hand over several at once.
    const watch = new IntersectionObserver((entries) => setAway(!entries[entries.length - 1].isIntersecting));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <div ref={own}>{children}</div>
      <LazyMotion features={domAnimation}>
        <AnimatePresence>
          {away ? (
            <m.div
              initial={still ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: duration.sheetOut } }}
              transition={{ duration: duration.sheetIn, ease: ease.out }}
              className="fixed inset-x-0 bottom-[calc(max(14px,env(safe-area-inset-bottom))+4.75rem)] z-30 px-(--gutter) md:bottom-4 lg:hidden"
            >
              <div className="mx-auto max-w-md rounded-[1.875rem] bg-card/90 p-1.5 shadow-lift backdrop-blur-md">{children}</div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </LazyMotion>
    </>
  );
}

const V2_PURCHASE: PurchaseDress = { Price: V2Price, heart: false, Pin: PinnedAction, address: true };
// In the card's quick sheet (19f4): the button stays in the sheet, and the collection page's address is left alone.
const QUICK_PURCHASE: PurchaseDress = { Price: V2Price, heart: false, Pin: Plain, address: false };

/** The purchase block in the new store (Phase 19f1): the kit price, the heart on the photo, the button held in reach. */
export function V2ProductPurchase(props: ComponentProps<typeof ProductPurchase>) {
  return <ProductPurchase {...props} dress={V2_PURCHASE} />;
}

/** The same purchase block in the card's quick sheet. */
export function QuickPurchase(props: ComponentProps<typeof ProductPurchase>) {
  return <ProductPurchase {...props} dress={QUICK_PURCHASE} />;
}
