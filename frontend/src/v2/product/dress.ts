import type { ProductDress } from "@/features/products/product-detail";

import { PromiseList } from "../home/promise-row";
import { ProductLooks } from "../looks/product-looks";
import { V2_LOOKBOOK } from "../sections/lookbook-section";
import { DeliveryDates } from "./delivery";
import { V2Extras } from "./extras";
import { V2Gallery } from "./gallery";
import { KeyFacts } from "./key-facts";
import { MoreFrom } from "./more";
import { WearWith } from "./pairs";
import { V2ProductPurchase } from "./purchase";
import { RecentOnProduct } from "./recently-viewed";

/**
 * The product page in the new store (Phase 19f1): rounded photos with the heart and Share on them, the name in the
 * display face, the kit price, when it arrives (19f3) and the promises under the purchase, its key facts large; then (19f2) the looks it is worn in, (U4) the pieces picked to wear with it and more from its
 * collection, then (U3) the pieces looked at lately. The footer under it gives the room to scroll the last piece above the dock.
 */
export const V2_PRODUCT: ProductDress = {
  // --stage is the widest a photo may be and still stand whole in the window, under the slim bar. Its column is that and
  // the small photos beside it, and never more than its share of the page. Relative: the photo's colours spread over it.
  layout:
    "relative container-page grid gap-6 pt-4 pb-8 [--stage:max(18rem,calc((100dvh-6.6rem)*0.8))] md:pt-8 lg:grid-cols-[min(calc(55%-1.9rem),calc(var(--stage)+4.75rem))_minmax(0,1fr)] lg:gap-14 lg:pt-10",
  title: "font-luxe font-light text-[clamp(2rem,5vw,3.25rem)] leading-[1.02] text-balance text-foreground",
  ornament: false,
  Gallery: V2Gallery,
  Purchase: V2ProductPurchase,
  Delivery: DeliveryDates,
  Promise: PromiseList,
  Facts: KeyFacts,
  Extras: V2Extras,
  lookbook: V2_LOOKBOOK,
  Worn: ProductLooks,
  Pairs: WearWith,
  More: MoreFrom,
  Recent: RecentOnProduct,
};
