import type { ProductDress } from "@/features/products/product-detail";

import { PromiseList } from "../home/promise-row";
import { V2Extras } from "./extras";
import { V2Gallery } from "./gallery";
import { V2ProductPurchase } from "./purchase";

/**
 * The product page in the new store (Phase 19f1): rounded photos with the heart and Share on them, the name in the
 * display face, the kit price, the promises under the purchase. On a phone the foot leaves room for the dock and the
 * button held above it.
 */
export const V2_PRODUCT: ProductDress = {
  layout: "container-page grid gap-6 pt-4 pb-40 md:pt-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-14 lg:pt-10 lg:pb-24",
  title: "font-display text-[clamp(2rem,5vw,3.25rem)] leading-[1.02] text-balance text-foreground",
  ornament: false,
  Gallery: V2Gallery,
  Purchase: V2ProductPurchase,
  Promise: PromiseList,
  Extras: V2Extras,
};
