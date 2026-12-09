"use client";

import { House, Search, ShoppingBag, Tag } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { useBag, useBagUi } from "@/features/bag/bag-provider";
import type { FrameWords } from "@/lib/frame-words";
import { cn } from "@/lib/utils";

import { duration, ease } from "../motion";
import { SearchSheet } from "../search/search-sheet";

/** Where Offers leads: the shop with only pieces below their MRP. */
export const OFFERS_HREF = "/shop?offers=1";

const ITEM =
  "relative grid h-12 w-14 place-items-center rounded-full text-foreground outline-none transition-transform duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring";

const FIELD = "input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable]";

/** True while the shopper types in a field, so the dock steps aside for the keyboard. */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const field = (t: EventTarget | null) => t instanceof HTMLElement && t.matches(FIELD);
    const on = (e: FocusEvent) => field(e.target) && setTyping(true);
    const off = (e: FocusEvent) => field(e.target) && setTyping(false);
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => {
      document.removeEventListener("focusin", on);
      document.removeEventListener("focusout", off);
    };
  }, []);
  return typing;
}

/**
 * The floating dock on phones (owner, 8 Dec 2026): Home, Search, Offers and the bag, always in reach of the thumb.
 * It steps down out of the way while the shopper types, and is gone on checkout, which has its own way forward.
 * Its spoken names and the search words are Mission Control's frame words.
 */
export function Dock({ words }: { words: FrameWords }) {
  const path = usePathname() ?? "/";
  const typing = useTyping();
  const reduce = useReducedMotion();
  const { data } = useBag();
  const { setOpen } = useBagUi();
  const count = data?.count ?? 0;
  if (path.startsWith("/checkout")) return null;
  const home = path === "/";
  return (
    <>
      {/* Room under the footer on a phone, so the dock never covers its last line. */}
      <div aria-hidden className="h-24 md:hidden" />
      <motion.nav
        aria-label="Store"
        initial={false}
        animate={typing ? { y: reduce ? 0 : 96, opacity: 0 } : { y: 0, opacity: 1 }}
        transition={{ duration: typing ? duration.sheetOut : duration.toast, ease: ease.out }}
        className={cn(
          "fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-40 mx-auto flex w-max gap-1 rounded-full border border-border p-1.5 shadow-lift md:hidden",
          "bg-card/75 backdrop-blur-xl backdrop-saturate-150",
          typing && "pointer-events-none",
        )}
      >
        <Link href="/" aria-label={words.dock_home} aria-current={home ? "page" : undefined} className={cn(ITEM, home && "bg-foreground text-background")}>
          <House aria-hidden strokeWidth={1.5} className="size-5" />
        </Link>
        <SearchSheet label={words.search_label} placeholder={words.search_placeholder} className={ITEM}>
          <Search aria-hidden strokeWidth={1.5} className="size-5" />
        </SearchSheet>
        <Suspense fallback={<OffersLink label={words.dock_offers} />}>
          <OffersItem label={words.dock_offers} path={path} />
        </Suspense>
        <button type="button" aria-label={`${words.dock_bag}, ${count} ${count === 1 ? "piece" : "pieces"}`} onClick={() => setOpen(true)} className={ITEM}>
          <ShoppingBag aria-hidden strokeWidth={1.5} className="size-5" />
          {count > 0 ? (
            <span aria-hidden className="absolute top-1.5 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-highlight-fill px-1 text-[0.6rem] leading-4 text-on-highlight tabular-nums">
              {count}
            </span>
          ) : null}
        </button>
      </motion.nav>
    </>
  );
}

function OffersLink({ label, on = false }: { label: string; on?: boolean }) {
  return (
    <Link href={OFFERS_HREF} aria-label={label} aria-current={on ? "page" : undefined} className={cn(ITEM, on && "bg-foreground text-background")}>
      <Tag aria-hidden strokeWidth={1.5} className="size-5" />
    </Link>
  );
}

/** Offers lit on the page it leads to. The address's picks are read inside a Suspense, so the rest of the dock never waits. */
function OffersItem({ label, path }: { label: string; path: string }) {
  const offers = useSearchParams()?.get("offers") === "1";
  return <OffersLink label={label} on={offers && path === "/shop"} />;
}
