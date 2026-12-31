import { LoadingScreen } from "@/components/layout/loading-screen";
import { LookbookSkeleton } from "@/v2/women/page-skeletons";

export default function Loading() {
  return (
    <LoadingScreen>
      <LookbookSkeleton />
    </LoadingScreen>
  );
}
