"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";

import { cardSchema } from "@/lib/api/products";
import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { ProductCard, ProductCardSkeleton } from "../kit/product-card";
import { LABEL } from "../look";
import { V2_GRID } from "../sections/products-section";
import { SectionHead } from "../sections/section-head";
import { clearViewed, forgetViewed, rememberViewed, subscribeViewed, viewedList, viewedSnapshot } from "./recent";

/**
 * The most pieces the row shows: two rows of four on a computer, two of three between, two of two on a phone. The
 * last card waits when it would stand alone on its row, as in More from.
 */
const SHOWN = 8;
/** The row shows only when at least this many pieces looked at before are still on the store. */
const AT_LEAST = 2;
const GRID = cn(
  V2_GRID,
  "max-md:[&>li:nth-child(n+5)]:hidden max-md:[&>li:nth-child(odd):last-child]:hidden",
  "md:max-xl:[&>li:nth-child(n+7)]:hidden md:max-xl:[&>li:nth-child(3n+1):last-child]:hidden xl:[&>li:nth-child(4n+1):last-child]:hidden",
);

const answerSchema = z.object({ products: z.array(cardSchema) });

/** Today's cards for the kept slugs, with the slugs asked, so the pieces gone from the store can be told apart. */
async function cardsOf(asked: string[]) {
  const res = await fetch(`/api/products?slugs=${asked.join(",")}`);
  if (!res.ok) throw new Error(`recent ${res.status}`);
  return { asked, cards: answerSchema.parse(await res.json()).products };
}

/**
 * Recently viewed (U3): the pieces opened lately on this device, newest first, with Clear. On a product page it
 * remembers the open piece and leaves it out of the row. The server draws nothing (the list lives on the device), so
 * the skeleton shows only when the device already holds enough pieces, and the row closes quietly when fewer than two
 * come back from the store.
 */
export function RecentlyViewed({ current, id = "recently-viewed-heading", className }: { current?: string; id?: string; className?: string }) {
  const snapshot = useSyncExternalStore(subscribeViewed, viewedSnapshot, () => "");
  const others = viewedList(snapshot)
    .filter((s) => s !== current)
    .slice(0, SHOWN);
  const enough = others.length >= AT_LEAST;
  const read = useQuery({ queryKey: ["recently-viewed", others.join(",")], queryFn: () => cardsOf(others), enabled: enough, staleTime: 30_000, retry: false });

  useEffect(() => {
    if (current) rememberViewed(current);
  }, [current]);

  // Pieces the store no longer shows leave the device list, but only after a full answer, never after a failure.
  const answer = read.data;
  useEffect(() => {
    if (!answer) return;
    const live = new Set(answer.cards.map((c) => c.slug));
    const gone = answer.asked.filter((s) => !live.has(s));
    if (gone.length > 0) forgetViewed(gone);
  }, [answer]);
  const cards = answer?.cards;

  const loading = enough && read.isPending;
  const shown = enough && (loading || (cards?.length ?? 0) >= AT_LEAST);
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        {shown ? (
          <m.section
            key="recent"
            aria-labelledby={id}
            aria-busy={loading}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: duration.base, ease } }}
            exit={{ opacity: 0, transition: { duration: duration.fast } }}
            className={className}
          >
            <SectionHead
              id={id}
              heading="Recently viewed"
              action={
                <button
                  type="button"
                  onClick={clearViewed}
                  className={cn(LABEL, "-mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-muted-foreground outline-none transition-colors duration-(--duration-base) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring")}
                >
                  Clear
                </button>
              }
            />
            <ul className={GRID} data-track-from="recent">
              {cards
                ? cards.map((card) => <ProductCard key={card.slug} card={card} />)
                : others.map((s, i) => <ProductCardSkeleton key={s} index={i} />)}
            </ul>
          </m.section>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}

/** The row on the new product page, under More from, set like it. */
export function RecentOnProduct({ current }: { current: string }) {
  return <RecentlyViewed current={current} className="container-page py-12 md:py-20" />;
}
