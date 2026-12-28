import type { ComponentType } from "react";

import { Breadcrumb } from "@/components/shared/breadcrumb";
import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown } from "@/components/shared/markdown";
import { ProductImage } from "@/components/shared/product-image";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { NotifyBlock } from "@/features/notify/notify-block";
import { ProductCardSkeleton } from "@/features/products/product-card";
import { GRID_BESIDE_FILTERS } from "@/features/products/product-grid";
import type { CollectionQuery } from "@/lib/api/collection-query";
import type { CollectionPage } from "@/lib/api/collections";
import { NOTIFY_DEFAULTS, type NotifyWords } from "@/lib/notify-defaults";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { otherSide, type Side } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { type BrowserProps, CollectionBrowser } from "./collection-browser";

/** The page's dress: the new store passes its own head, cover, spacing and browser; what the page shows stays one. */
export type CollectionDress = {
  /** The head (where it sits, name, words, cover), the cover and the name. */
  head: string;
  cover: string;
  title: string;
  /** Around the pieces, and the filter column beside them on a computer. */
  body: string;
  columns: string;
  /**
   * The pieces with their filters: a client component, so the new store passes its own (holding its cards and
   * styles) rather than those as props, which cannot cross to the browser.
   */
  Browser: ComponentType<BrowserProps>;
  /** The grid and a card's placeholder, for the loading page. */
  grid: string;
  Placeholder: ComponentType<{ index?: number }>;
  /**
   * Shown under the name, the loading page's too, so a tapped ring stays lit while its page loads: the new store's
   * category rings.
   */
  Rings?: ComponentType;
};
export const TODAY_COLLECTION: CollectionDress = {
  head: "container-page grid gap-8 pt-6 pb-10 md:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end lg:gap-16 lg:pb-14",
  cover: "relative order-first aspect-[3/2] overflow-hidden bg-surface lg:order-none lg:aspect-[5/4]",
  title: "font-luxe text-[clamp(2.75rem,7vw,5.5rem)] leading-[0.98] font-light text-balance text-ink",
  body: "container-page pb-24",
  columns: "mt-10 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12 xl:gap-16",
  Browser: CollectionBrowser,
  grid: GRID_BESIDE_FILTERS,
  Placeholder: ProductCardSkeleton,
};

type Crumb = { label: string; href: string };

type Props = {
  page: CollectionPage;
  query: CollectionQuery;
  /** Where the page sits, after Home. A collection sits under the page of every collection. */
  trail: Crumb[];
  /** Where the next pages come from, for a page that is not a collection (the shop). */
  source?: string;
  notify?: NotifyWords;
  dress?: CollectionDress;
  /** The half of the store on show, and the page of the same pieces on the other side. */
  side?: Side;
  otherHref?: string;
};

/** A collection page: where it sits, its name, words and cover, then its pieces with their filters. */
export function CollectionView({ page, query, trail, source, notify = NOTIFY_DEFAULTS, dress = TODAY_COLLECTION, side, otherHref }: Props) {
  const { collection } = page;
  const other = side && otherHref && page.other_side > 0 ? { side: otherSide(side), count: page.other_side, href: otherHref, more: page.total > 0 } : undefined;
  return (
    <>
      <header className={dress.head}>
        <div className="flex flex-col gap-6">
          {/* The rings stand for the trail where they show (All leads back), and keep the name at one height on every page. */}
          {dress.Rings ? null : <Breadcrumb trail={[{ label: "Home", href: "/" }, ...trail]} />}
          <HeadingRise as="h1" text={collection.name} immediate className={dress.title} />
          {dress.Rings ? <dress.Rings /> : null}
          {collection.description ? (
            <Markdown text={collection.description} className="max-w-prose text-base leading-relaxed text-pretty text-muted-foreground" />
          ) : null}
          {/* While nothing in it can be reserved or bought, the collection has its own list. */}
          {collection.can_join && !source ? (
            <div className="w-full max-w-sm">
              <NotifyBlock list={{ kind: "collection", slug: collection.slug }} words={notify} />
            </div>
          ) : null}
        </div>
        {collection.cover ? (
          <div className={dress.cover}>
            <ProductImage
              image={{ ...collection.cover, alt: collection.cover.alt || collection.name }}
              sizes={`(min-width: 1024px) 42vw, ${FULL_WIDTH}`}
              priority
              className="size-full object-cover"
            />
          </div>
        ) : null}
      </header>
      <dress.Browser slug={collection.slug} source={source} initial={page} query={query} layout={{ body: dress.body, columns: dress.columns }} side={side} other={other} />
    </>
  );
}

/** Loading placeholder with the shape of a collection page. */
export function CollectionSkeleton({ dress = TODAY_COLLECTION }: { dress?: CollectionDress }) {
  const { Placeholder } = dress;
  return (
    <div aria-busy aria-label="Loading collection">
      <div className={dress.head}>
        <div className="flex flex-col gap-6">
          {dress.Rings ? null : <Skeleton className="h-3 w-40" />}
          {/* The name's own type, so what sits under it (the rings) is at the same height before and after. */}
          <Skeleton className={cn(dress.title, "w-48 max-w-full")}>&nbsp;</Skeleton>
          {dress.Rings ? <dress.Rings /> : null}
          <Skeleton className={cn("h-4", skeletonWidth(3))} />
          <Skeleton className={cn("h-4", skeletonWidth(5))} />
        </div>
        <Skeleton className={dress.cover} />
      </div>
      <div className={dress.body}>
        <Skeleton className="h-16 w-full" />
        <div className={dress.columns}>
          <div className="hidden flex-col gap-4 lg:flex">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className={cn("h-11", skeletonWidth(i + 1))} />
            ))}
          </div>
          <ul className={dress.grid}>
            {Array.from({ length: 6 }, (_, i) => (
              <Placeholder key={i} index={i} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
