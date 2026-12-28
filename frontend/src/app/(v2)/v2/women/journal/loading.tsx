import { LoadingScreen } from "@/components/layout/loading-screen";
import { HerJournalSkeleton } from "@/v2/women/page-skeletons";

export default function Loading() {
  return (
    <LoadingScreen>
      <HerJournalSkeleton />
    </LoadingScreen>
  );
}
