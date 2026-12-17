"use client";

import { Check, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { type Sort, SORT_OPTIONS } from "@/lib/api/collection-query";
import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

const BAR_BUTTON =
  "tracking-label inline-flex min-h-14 items-center justify-center gap-2 text-[0.7rem] uppercase text-foreground transition-[scale] duration-(--duration-fast) active:scale-[0.97]";

type Props = {
  /** The Sort and Filter row at the top of the list: the bar shows once it has scrolled up out of view. */
  toolbar: HTMLElement | null;
  sort: Sort;
  /** How many filters are on. */
  picked: number;
  onSort: (sort: Sort) => void;
  onFilter: () => void;
};

/**
 * On phones, Sort and Filter stay in reach of the thumb at the bottom of the screen once the top row is gone. Sort
 * opens a sheet of the orders with a tick on the one in use; Filter opens the filter sheet.
 */
export function SortFilterBar({ toolbar, sort, picked, onSort, onFilter }: Props) {
  const still = useReducedMotion() ?? false;
  const [shown, setShown] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  useEffect(() => {
    if (!toolbar) return;
    // Only when the row is above the screen: before the shopper reaches it, the top row is still to come.
    // The newest entry wins: a busy page can hand over several at once.
    const watch = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      setShown(!e.isIntersecting && e.boundingClientRect.top < 0);
    });
    watch.observe(toolbar);
    return () => watch.disconnect();
  }, [toolbar]);

  const label = SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "Featured";
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {shown ? (
          <m.div
            key="bar"
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 divide-x divide-border border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
            initial={still ? { opacity: 0 } : { y: "100%" }}
            animate={still ? { opacity: 1 } : { y: 0 }}
            exit={still ? { opacity: 0 } : { y: "100%" }}
            transition={{ duration: duration.base, ease }}
          >
            <button type="button" onClick={() => setSortOpen(true)} aria-haspopup="dialog" aria-label={`Sort, ${label}`} className={BAR_BUTTON}>
              <ButtonIcon label="Sort" />
              <span className="text-muted-foreground">Sort</span>
              <span className="max-w-[10rem] truncate normal-case tracking-normal">{label}</span>
            </button>
            <button type="button" onClick={onFilter} aria-haspopup="dialog" aria-label={picked > 0 ? `Filter, ${picked} on` : "Filter"} className={BAR_BUTTON}>
              <SlidersHorizontal aria-hidden className="size-4" strokeWidth={1.5} />
              Filter
              {picked > 0 ? <span className="tabular-nums">({picked})</span> : null}
            </button>
          </m.div>
        ) : null}
      </AnimatePresence>
      <Sheet open={sortOpen} onOpenChange={setSortOpen}>
        <SheetContent side="bottom" showCloseButton={false} className="gap-0 border-border p-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetTitle className="tracking-label flex h-14 items-center border-b border-border px-5 text-[0.7rem] uppercase text-foreground">Sort by</SheetTitle>
          <div role="radiogroup" aria-label="Sort by" className="flex flex-col py-2">
            {SORT_OPTIONS.map((o) => (
              <SheetClose
                key={o.value}
                role="radio"
                aria-checked={o.value === sort}
                onClick={() => o.value !== sort && onSort(o.value)}
                className={cn("flex min-h-12 items-center justify-between px-5 text-left text-base", o.value === sort ? "text-foreground" : "text-muted-foreground")}
              >
                {o.label}
                {o.value === sort ? <Check aria-hidden className="size-4" strokeWidth={1.5} /> : null}
              </SheetClose>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </LazyMotion>
  );
}
