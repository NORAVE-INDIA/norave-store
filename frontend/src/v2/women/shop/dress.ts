import type { CollectionDress } from "@/features/collections/collection-view";
import { V2_COLLECTION } from "@/v2/collections/dress";

import { HerCardSkeleton } from "../her-card";
import { HerCollectionBrowser } from "./browser";
import { HER_GRID } from "./grid";

/** The shop and a collection on the women's side: the new store's page, its name in italic and its pieces in her cards. */
export const HER_COLLECTION: CollectionDress = { ...V2_COLLECTION, title: `${V2_COLLECTION.title} italic`, Browser: HerCollectionBrowser, grid: HER_GRID, Placeholder: HerCardSkeleton };
