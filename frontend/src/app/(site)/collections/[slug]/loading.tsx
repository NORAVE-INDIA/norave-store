import { LoadingScreen } from "@/components/layout/loading-screen";
import { CollectionSkeleton } from "@/features/collections/collection-view";

export default function Loading() {
  return (
    <LoadingScreen>
      <CollectionSkeleton />
    </LoadingScreen>
  );
}
