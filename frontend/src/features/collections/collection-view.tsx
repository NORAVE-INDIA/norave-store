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
import { cn } from "@/lib/utils";

import { CollectionBrowser } from "./collection-browser";

const HEAD = "container-page grid gap-8 pt-6 pb-10 md:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end lg:gap-16 lg:pb-14";
const COVER = "relative order-first aspect-[3/2] overflow-hidden bg-surface lg:order-none lg:aspect-[5/4]";
const TITLE = "font-luxe text-[clamp(2.75rem,7vw,5.5rem)] leading-[0.98] font-light text-balance text-ink";
const BODY = "container-page pb-24";
const COLUMNS = "mt-10 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12 xl:gap-16";

type Crumb = { label: string; href: string };

type Props = {
  page: CollectionPage;
  query: CollectionQuery;
  /** Where the page sits, after Home. A collection sits under the page of every collection. */
  trail: Crumb[];
  /** Where the next pages come from, for a page that is not a collection (the shop). */
  source?: string;
  notify?: NotifyWords;
};

/** A collection page: where it sits, its name, words and cover, then its pieces with their filters. */
export function CollectionView({ page, query, trail, source, notify = NOTIFY_DEFAULTS }: Props) {
  const { collection } = page;
  return (
    <>
      <header className={HEAD}>
        <div className="flex flex-col gap-6">
          <Breadcrumb trail={[{ label: "Home", href: "/" }, ...trail]} />
          <HeadingRise as="h1" text={collection.name} immediate className={TITLE} />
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
          <div className={COVER}>
            <ProductImage
              image={{ ...collection.cover, alt: collection.cover.alt || collection.name }}
              sizes="(min-width: 1024px) 42vw, 100vw"
              priority
              className="size-full object-cover"
            />
          </div>
        ) : null}
      </header>
      <CollectionBrowser slug={collection.slug} source={source} initial={page} query={query} layout={{ body: BODY, columns: COLUMNS }} />
    </>
  );
}

/** Loading placeholder with the shape of a collection page. */
export function CollectionSkeleton() {
  return (
    <div aria-busy aria-label="Loading collection">
      <div className={HEAD}>
        <div className="flex flex-col gap-6">
          <Skeleton className="h-3 w-40" />
          <Skeleton className={cn("h-16", skeletonWidth(1))} />
          <Skeleton className={cn("h-4", skeletonWidth(3))} />
          <Skeleton className={cn("h-4", skeletonWidth(5))} />
        </div>
        <Skeleton className={COVER} />
      </div>
      <div className={BODY}>
        <Skeleton className="h-16 w-full" />
        <div className={COLUMNS}>
          <div className="hidden flex-col gap-4 lg:flex">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className={cn("h-11", skeletonWidth(i + 1))} />
            ))}
          </div>
          <ul className={GRID_BESIDE_FILTERS}>
            {Array.from({ length: 6 }, (_, i) => (
              <ProductCardSkeleton key={i} index={i} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
