"use client";

import { ASIDE, type BrowserDress, type BrowserProps, CollectionBrowser } from "@/features/collections/collection-browser";
import { cn } from "@/lib/utils";

import { ProductCard, ProductCardSkeleton } from "../kit/product-card";
import { LABEL, PILL } from "../look";
import { V2_COLLECTION_GRID } from "./grid";

const LINE = "rounded-full border px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The pieces and filters in the new store (Phase 19e2): the rounded cards, a row of round controls with Offers in it,
 * rounded chips, and no bar at the foot of a phone, which belongs to the dock.
 */
export const V2_BROWSER: BrowserDress = {
  Card: ProductCard,
  Placeholder: ProductCardSkeleton,
  grid: V2_COLLECTION_GRID,
  toolbar: "flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-3 py-2",
  controls: "flex items-center gap-2 sm:ml-auto",
  count: cn(LABEL, "text-muted-foreground"),
  filter: cn(LINE, "inline-flex min-h-11 items-center gap-2 border-border text-foreground transition-transform duration-120 ease-snap active:scale-[0.97] lg:hidden"),
  // Below a computer the sort lives in the "Filter and sort" sheet, so a long choice is never cut short.
  sort: "hidden min-h-11 w-52 rounded-full px-4 lg:flex",
  offers: true,
  footBar: false,
  // Under the taller header (the wordmark and the menu words below it).
  aside: cn("top-40 max-h-[calc(100dvh-11rem)]", ASIDE),
  lineButton:
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-foreground px-7 text-sm font-medium text-foreground transition-[color,background-color,scale] duration-120 ease-snap hover:bg-foreground hover:text-background active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
  empty: "font-luxe text-3xl leading-tight text-balance text-foreground md:text-4xl",
  panel: {
    legend: cn(LABEL, "mb-4 text-muted-foreground"),
    chip: "min-h-11 min-w-11 rounded-full border px-4 text-sm",
    chipOn: "border-foreground bg-foreground text-background",
    chipOff: "border-border text-foreground [@media(hover:hover)]:hover:border-foreground",
    box: "size-5 rounded-md border",
    sheetName: "Filter and sort",
    sortInSheet: true,
    sheet: "rounded-t-card",
    title: cn(LABEL, "font-sans text-foreground"),
    close: "rounded-full",
    sheetButton: cn(PILL, "w-full justify-center"),
  },
};

export function V2CollectionBrowser(props: BrowserProps) {
  return <CollectionBrowser {...props} dress={V2_BROWSER} />;
}
