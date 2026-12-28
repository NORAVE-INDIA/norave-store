import { LoadingScreen } from "@/components/layout/loading-screen";
import { HerLookbookSkeleton } from "@/v2/women/page-skeletons";

export default function Loading() {
  return (
    <LoadingScreen>
      <HerLookbookSkeleton />
    </LoadingScreen>
  );
}
