import type { CollectionDress } from "@/features/collections/collection-view";

import { ProductCardSkeleton } from "../kit/product-card";
import { CategoryRingsSkeleton } from "../frame/rings";
import { V2CollectionBrowser } from "./browser";
import { V2_COLLECTION_GRID } from "./grid";
import { PageRings } from "./rings";

/**
 * The shop and collection pages in the new store (Phase 19e2): the name in the display face over a rounded cover, and the
 * category rings under the name (owner, 17 Dec 2026).
 */
export const V2_COLLECTION: CollectionDress = {
  head: "container-page grid gap-6 pt-4 pb-8 md:pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end lg:gap-14 lg:pb-12",
  cover: "relative order-first aspect-[3/2] overflow-hidden rounded-card bg-surface lg:order-none lg:aspect-[5/4]",
  title: "font-luxe font-light text-[clamp(2.25rem,6vw,4.5rem)] leading-[0.98] text-balance text-foreground",
  body: "container-page pb-28 lg:pb-24",
  columns: "mt-6 lg:mt-8 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12 xl:gap-16",
  Browser: V2CollectionBrowser,
  grid: V2_COLLECTION_GRID,
  Placeholder: ProductCardSkeleton,
  Rings: PageRings,
  RingsSkeleton: CategoryRingsSkeleton,
};
