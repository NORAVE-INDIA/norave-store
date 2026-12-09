import type { CollectionsDress } from "@/features/collections/collections-body";

import { CollectionTile } from "./collection-tile";

/** The page of every collection in the new store (Phase 19e3): the name in the display face over rounded photo cards. */
export const V2_COLLECTIONS: CollectionsDress = {
  page: "container-page pt-6 pb-28 md:pt-10 lg:pb-24",
  title: "font-luxe font-light text-[clamp(2.25rem,6vw,4.5rem)] leading-[0.98] text-balance text-foreground",
  grid: "mt-8 grid list-none grid-cols-2 gap-3 md:mt-10 md:grid-cols-3 md:gap-5 xl:grid-cols-4",
  Tile: CollectionTile,
};
