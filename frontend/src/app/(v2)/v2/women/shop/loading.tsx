import { LoadingScreen } from "@/components/layout/loading-screen";
import { CollectionSkeleton } from "@/features/collections/collection-view";
import { HER_COLLECTION } from "@/v2/women/shop/dress";

/** The women's shop loading: the shop's placeholder with her cards. */
export default function Loading() {
  return (
    <LoadingScreen>
      <CollectionSkeleton dress={HER_COLLECTION} />
    </LoadingScreen>
  );
}
