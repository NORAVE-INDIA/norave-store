"use client";

import { SlidersHorizontal } from "lucide-react";
import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ComponentType, useLayoutEffect, useRef, useState, useTransition } from "react";

import { OtherSide, type OtherSideProps } from "@/components/shared/other-side";
import { PxSelect } from "@/components/shared/px-select";
import { ProductCard, ProductCardSkeleton } from "@/features/products/product-card";
import { GRID_BESIDE_FILTERS } from "@/features/products/product-grid";
import { track } from "@/lib/analytics/track";
import { type CollectionQuery, DEFAULT_QUERY, filterCount, hasFilters, queryString, type Sort, SORT_OPTIONS } from "@/lib/api/collection-query";
import type { CollectionPage } from "@/lib/api/collections";
import type { ProductCard as Card } from "@/lib/api/products";
import { duration, ease } from "@/lib/motion";
import { type Side, withSide } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { type Places, placesOf, shuffle } from "./card-shuffle";
import { type Facets, FilterPanel, FilterSheet, type PanelDress, TODAY_PANEL } from "./collection-filters";
import { OffersChip } from "./offers-chip";
import { SortFilterBar } from "./sort-filter-bar";
import { type MoreState, useMoreProducts } from "./use-more-products";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ButtonIcon } from "@/components/shared/button-icon";

/** The filter column's hold and its own scroll; room on the sides for the focus rings. */
export const ASIDE = "sticky under-header -mx-2 flex max-h-[calc(100dvh-var(--header-shown)-2rem)] flex-col";

/**
 * The browser's dress: the new store passes its own cards, row, buttons and filters; the picks, the address and
 * Load more stay one.
 */
export type BrowserDress = {
  /** The cards in the grid, their loading placeholders and the grid. */
  Card: ComponentType<{ card: Card; priority?: boolean; rising?: boolean }>;
  Placeholder: ComponentType<{ index?: number }>;
  grid: string;
  /** The row over the grid, its count, the Filter button and the sort. */
  toolbar: string;
  /** The controls in the row: Offers, Filter and the sort. */
  controls: string;
  count: string;
  filter: string;
  sort: string;
  /** The Offers chip in the row (the new store). */
  offers: boolean;
  /** The Sort and Filter bar held at the foot of a phone (today's; the new store's foot is the dock). */
  footBar: boolean;
  /**
   * The computer's filter column: held under the header while the pieces scroll, and scrolling on its own when its open
   * sections are taller than the screen.
   */
  aside: string;
  /** The quiet second action (Show more, Clear all) and the empty page's line. */
  lineButton: string;
  empty: string;
  panel: PanelDress;
};
export const TODAY_BROWSER: BrowserDress = {
  Card: ProductCard,
  Placeholder: ProductCardSkeleton,
  grid: GRID_BESIDE_FILTERS,
  toolbar: "flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-border py-2",
  controls: "ml-auto flex items-center gap-1 sm:gap-3",
  count: "tracking-label text-[0.7rem] uppercase text-muted-foreground",
  filter: "tracking-label inline-flex min-h-11 items-center gap-2 px-2 text-[0.7rem] uppercase text-foreground transition-[scale] duration-(--duration-fast) active:scale-[0.97] lg:hidden",
  sort: "min-h-11 w-48 sm:w-56",
  offers: false,
  footBar: true,
  aside: ASIDE,
  lineButton:
    "tracking-label inline-flex min-h-12 items-center justify-center gap-2 border border-foreground px-8 text-xs uppercase text-foreground transition-[color,background-color,scale] duration-(--duration-base) hover:bg-foreground hover:text-background active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
  empty: "font-luxe text-3xl leading-tight text-balance text-ink md:text-4xl",
  panel: TODAY_PANEL,
};

export type BrowserProps = {
  slug: string;
  /** Where the next pages come from; a collection's own by default. */
  source?: string;
  initial: CollectionPage;
  query: CollectionQuery;
  /** The page's own spacing, shared with its loading placeholder. */
  layout: { body: string; columns: string };
  /** The half of the store on show; the picks keep it in the address and the next pages ask for it. */
  side?: Side;
  /** The other side's pieces for the same picks, one line away at the end. */
  other?: OtherSideProps;
};

/** The pieces of a collection with their filters and order. The picks live in the page address, so a shared link keeps them. */
export function CollectionBrowser({ slug, source = `/api/collections/${slug}`, initial, query, layout, side, other, dress = TODAY_BROWSER }: BrowserProps & { dress?: BrowserDress }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [sheetOpen, setSheetOpen] = useState(false);
  // The button that opened the filters (the row's or the foot bar's), where focus goes back when they close.
  const opener = useRef<HTMLElement | null>(null);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const more = useMoreProducts(source, initial, query, side);
  const facets: Facets = initial;
  // Where the cards stood when the picks changed, so the new list can move them like the pieces of a puzzle.
  const grid = useRef<HTMLUListElement>(null);
  const places = useRef<Places | null>(null);
  const sheetPlaces = useRef<Places | null>(null);
  const sheetSlugs = useRef("");
  const still = useReducedMotion() ?? false;
  const slugs = more.products.map((p) => p.slug);
  const openFilters = () => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheetPlaces.current = placesOf(grid.current, slugs);
    sheetSlugs.current = slugs.join(" ");
    setSheetOpen(true);
  };
  // Picks made in the phone sheet would move the cards behind it; they move as the sheet goes away instead.
  const closeFilters = () => {
    setSheetOpen(false);
    const from = sheetPlaces.current;
    sheetPlaces.current = null;
    if (!from) return;
    if (pending) places.current = from;
    else if (sheetSlugs.current !== slugs.join(" ") && !still && grid.current) shuffle(grid.current, slugs, from);
  };
  useLayoutEffect(() => {
    const from = places.current;
    places.current = null;
    if (from && !still && grid.current) shuffle(grid.current, slugs, from);
    // Only a new first page (new picks) moves the cards; more cards while scrolling rise on their own. The list on
    // every render would spend the snapshot on the render that only dims the grid while the new page loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  // A collection that can be joined has nothing to buy yet, so "In stock only" would only ever show an empty page.
  const showInStock = !initial.collection.can_join;
  // Offers has its own chip in the new store; today's has none, so there a shared link's Offers counts and clears as a filter.
  const picked = filterCount(query) + (!dress.offers && query.offers ? 1 : 0);

  const apply = (next: CollectionQuery) => {
    if (next.sort !== query.sort) track("sort", { slug, sort: next.sort });
    else
      track("filter", {
        slug,
        size: next.sizes.join(", ").slice(0, 60),
        colour: next.colours.join(", ").slice(0, 60),
        available: next.available,
        offers: next.offers,
        state: next.states.join(", "),
        discount: next.discount,
        ...(next.minPrice !== null ? { min_price: next.minPrice } : {}),
        ...(next.maxPrice !== null ? { max_price: next.maxPrice } : {}),
      });
    const qs = queryString(next);
    if (!sheetOpen) places.current = placesOf(grid.current, slugs);
    startTransition(() => router.replace(withSide(qs ? `${pathname}?${qs}` : pathname, side ?? null), { scroll: false }));
  };
  // The panel's Clear all leaves Offers where it has its own chip; the empty page's clears every choice.
  const clear = () => apply({ ...DEFAULT_QUERY, sort: query.sort, offers: dress.offers && query.offers });
  const clearAll = () => apply({ ...DEFAULT_QUERY, sort: query.sort });

  return (
    <section aria-labelledby="pieces-heading" className={layout.body}>
      <h2 id="pieces-heading" className="sr-only">
        Pieces
      </h2>
      <div ref={setToolbar} className={dress.toolbar}>
        <Count total={more.total} className={dress.count} />
        <div className={dress.controls}>
          {dress.offers ? <OffersChip on={query.offers} onToggle={() => apply({ ...query, offers: !query.offers })} /> : null}
          <button
            type="button"
            onClick={openFilters}
            aria-haspopup="dialog"
            aria-label={picked > 0 ? `${dress.panel.sheetName}, ${picked} on` : undefined}
            className={dress.filter}
          >
            <SlidersHorizontal aria-hidden className="size-4" strokeWidth={1.5} />
            {dress.panel.sheetName}
            {picked > 0 ? <span className="tabular-nums">({picked})</span> : null}
          </button>
          <PxSelect label="Sort by" value={query.sort} onChange={(v) => apply({ ...query, sort: v as Sort })} items={SORT_OPTIONS} className={dress.sort} />
        </div>
      </div>
      <div className={layout.columns}>
        <aside aria-label="Filters" className="hidden lg:block">
          {/* Its own box: the scroll area sets its position itself, so sticky on it never held. */}
          <div className={dress.aside}>
            <ScrollArea viewportClassName="px-2 pb-6">
              <FilterPanel facets={facets} query={query} onChange={apply} onClear={clear} showInStock={showInStock} dress={dress.panel} picked={picked} />
            </ScrollArea>
          </div>
        </aside>
        <div aria-busy={pending || more.loading} className={cn("transition-opacity duration-(--duration-base) motion-reduce:transition-none", pending && "opacity-50")}>
          {more.products.length === 0 ? (
            <Empty filtered={hasFilters(query)} onClear={clearAll} dress={dress} other={Boolean(other)} />
          ) : (
            <ul ref={grid} className={dress.grid}>
              {more.products.map((card, i) => (
                <dress.Card key={card.slug} card={card} priority={i < 2} rising={i >= initial.products.length} />
              ))}
              {more.loading ? [0, 1, 2].map((i) => <dress.Placeholder key={`more-${i}`} index={i} />) : null}
            </ul>
          )}
          <More cursor={more.cursor} loading={more.loading} failed={more.failed} sentinel={more.sentinel} onMore={more.loadMore} button={dress.lineButton} />
          {other && !more.cursor ? <OtherSide {...other} className={more.products.length > 0 ? "mt-14" : undefined} /> : null}
        </div>
      </div>
      {dress.footBar ? <SortFilterBar toolbar={toolbar} sort={query.sort} picked={picked} onSort={(sort) => apply({ ...query, sort })} onFilter={openFilters} /> : null}
      <FilterSheet
        sort={dress.panel.sortInSheet ? { value: query.sort, onChange: (sort) => apply({ ...query, sort }) } : undefined}
        open={sheetOpen}
        onOpenChange={(open) => (open ? setSheetOpen(true) : closeFilters())}
        returnFocus={opener}
        facets={facets} query={query} total={more.total} pending={pending} onChange={apply} onClear={clear} showInStock={showInStock} dress={dress.panel} picked={picked} />
    </section>
  );
}

/** How many pieces the picks leave. The number settles in once each time it changes, never on the first view. */
function Count({ total, className }: { total: number; className: string }) {
  const still = useReducedMotion() ?? false;
  const [start] = useState(total);
  const [moved, setMoved] = useState(false);
  if (!moved && total !== start) setMoved(true);
  return (
    <LazyMotion features={domAnimation}>
      <p aria-live="polite" className={className}>
        <m.span
          key={total}
          className="inline-block text-foreground tabular-nums"
          initial={still || !moved ? false : { opacity: 0, y: 8, filter: "blur(2px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: duration.base, ease }}
        >
          {total}
        </m.span>{" "}
        {total === 1 ? "piece" : "pieces"}
      </p>
    </LazyMotion>
  );
}

function Empty({ filtered, onClear, dress, other }: { filtered: boolean; onClear: () => void; dress: BrowserDress; other: boolean }) {
  const still = useReducedMotion() ?? false;
  return (
    <LazyMotion features={domAnimation}>
    <m.div
      initial={still ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: duration.base, ease }}
      className="flex flex-col items-start gap-6 py-12"
    >
      <p className={dress.empty}>
        {filtered ? "No pieces match these choices." : "This collection has nothing in it yet."}
      </p>
      {filtered ? (
        <button type="button" onClick={onClear} className={dress.lineButton}>
          <ButtonIcon label="Clear all" />
          Clear all
        </button>
      ) : other ? null : (
        <Link href="/shop" className={dress.lineButton}>
          <ButtonIcon label="See every piece" />
          See every piece
        </Link>
      )}
    </m.div>
    </LazyMotion>
  );
}

type MoreProps = Pick<MoreState, "cursor" | "loading" | "failed" | "sentinel"> & { onMore: () => void; button: string };

/** The end of the list: it loads the next page as it nears the screen, and the button does the same by hand. */
function More({ cursor, loading, failed, sentinel, onMore, button }: MoreProps) {
  if (!cursor) return null;
  return (
    <div ref={sentinel} className="mt-16 flex flex-col items-center gap-4">
      {failed ? (
        <p role="status" className="text-sm text-muted-foreground">
          The next pieces could not load.
        </p>
      ) : null}
      <button type="button" onClick={onMore} disabled={loading} className={button}>
        <ButtonIcon label={loading ? "Loading" : failed ? "Try again" : "Show more"} />
        {loading ? "Loading" : failed ? "Try again" : "Show more"}
      </button>
    </div>
  );
}
