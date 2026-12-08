"use client";

import { Bell } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { type ComponentProps, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { SOLID_BUTTON } from "@/components/shared/solid-button";
import { Plain, type PurchaseDress, ProductPurchase } from "@/features/products/product-purchase";
import { cn } from "@/lib/utils";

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
 * True while the element is out of view (above or below), and when given, while `worth` still says the bar has
 * something to offer. The newest entry wins: a busy page can hand over several at once.
 */
function useAway(own: RefObject<HTMLDivElement | null>, worth?: (el: HTMLElement) => boolean) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = own.current;
    if (!el) return;
    const watch = new IntersectionObserver((entries) => setAway(!entries[entries.length - 1].isIntersecting && (worth?.(el) ?? true)));
    watch.observe(el);
    return () => watch.disconnect();
  }, [own, worth]);
  return away;
}

/** The bar at the foot of a phone screen, just above the dock; on a computer the details column already stays in view. */
function FootBar({ show, children }: { show: boolean; children: ReactNode }) {
  const still = useReducedMotion() ?? false;
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {show ? (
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
  );
}

/** The button that adds to the bag, and a copy of it held at the foot of a phone screen while it is out of view. */
export function PinnedAction({ children }: { children: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const away = useAway(own);
  return (
    <>
      <div ref={own}>{children}</div>
      <FootBar show={away}>{children}</FootBar>
    </>
  );
}

/** Where the Notify me join starts: its field, or its one tap button for a shopper it already knows. */
const joinStart = (el: HTMLElement) => el.querySelector<HTMLElement>("[data-join-start]");
const canJoin = (el: HTMLElement) => joinStart(el) !== null;

/**
 * Notify me held at the foot of a phone screen (Phase 19f4b). The form cannot be copied into the bar, so the bar's
 * button brings the form into view and puts the cursor in its field (or on its one tap button). Once the shopper has
 * joined there is nothing left to start, so the bar stays away.
 */
export function PinnedJoin({ children }: { children: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const away = useAway(own, canJoin);
  const still = useReducedMotion() ?? false;
  const go = () => {
    const start = own.current && joinStart(own.current);
    if (!start) return;
    start.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    start.focus({ preventScroll: true });
  };
  return (
    <>
      <div ref={own}>{children}</div>
      <FootBar show={away}>
        <button type="button" onClick={go} className={cn(SOLID_BUTTON, "gap-2")}>
          <Bell aria-hidden strokeWidth={1.75} className="size-4" />
          Notify me
        </button>
      </FootBar>
    </>
  );
}

const V2_PURCHASE: PurchaseDress = { Price: V2Price, heart: false, Pin: PinnedAction, Join: PinnedJoin, address: true };
// In the card's quick sheet (19f4): the button stays in the sheet, and the collection page's address is left alone.
const QUICK_PURCHASE: PurchaseDress = { Price: V2Price, heart: false, Pin: Plain, Join: Plain, address: false };

/** The purchase block in the new store (Phase 19f1): the kit price, the heart on the photo, the button held in reach. */
export function V2ProductPurchase(props: ComponentProps<typeof ProductPurchase>) {
  return <ProductPurchase {...props} dress={V2_PURCHASE} />;
}

/** The same purchase block in the card's quick sheet. */
export function QuickPurchase(props: ComponentProps<typeof ProductPurchase>) {
  return <ProductPurchase {...props} dress={QUICK_PURCHASE} />;
}
