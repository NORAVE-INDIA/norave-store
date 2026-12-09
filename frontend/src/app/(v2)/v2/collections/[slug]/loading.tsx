import { LoadingScreen } from "@/components/layout/loading-screen";
import { CollectionSkeleton } from "@/features/collections/collection-view";
import { V2_COLLECTION } from "@/v2/collections/dress";

/** A collection loading in the new store: the placeholder in the new dress. */
export default function Loading() {
  return (
    <LoadingScreen>
      <CollectionSkeleton dress={V2_COLLECTION} />
    </LoadingScreen>
  );
}
