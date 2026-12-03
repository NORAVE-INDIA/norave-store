import { LoadingScreen } from "@/components/layout/loading-screen";
import { PageSkeleton } from "@/components/layout/page-skeleton";

export default function Loading() {
  return (
    <LoadingScreen>
      <PageSkeleton />
    </LoadingScreen>
  );
}
