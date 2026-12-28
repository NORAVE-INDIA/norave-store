import type { CollectionDress } from "@/features/collections/collection-view";

import { ProductCardSkeleton } from "../kit/product-card";
import { V2CollectionBrowser } from "./browser";
import { V2_COLLECTION_GRID } from "./grid";
import { PageRings } from "./rings";

/**
 * The shop and collection pages in the new store (Phase 19e2): the name in the display face over a rounded cover, and the
 * category rings under the name (owner, 17 Dec 2026).
 */
export const V2_COLLECTION: CollectionDress = {
  // The name and the rings always first and at the top, the cover after them, so the rings stay put from page to page
  // (owner, 17 Dec 2026: they moved when going from All to a collection with a cover). One set column on a phone, so a
  // long row of rings scrolls inside it instead of widening the page.
  head: "container-page grid grid-cols-1 gap-6 pt-4 pb-8 md:pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-start lg:gap-14 lg:pb-12",
  cover: "relative aspect-[3/2] overflow-hidden rounded-card bg-surface lg:aspect-[5/4]",
  title: "font-luxe font-light text-[clamp(2.25rem,6vw,4.5rem)] leading-[0.98] text-balance text-foreground",
  body: "container-page pb-28 lg:pb-24",
  columns: "mt-6 lg:mt-8 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12 xl:gap-16",
  Browser: V2CollectionBrowser,
  grid: V2_COLLECTION_GRID,
  Placeholder: ProductCardSkeleton,
  Rings: PageRings,
};
