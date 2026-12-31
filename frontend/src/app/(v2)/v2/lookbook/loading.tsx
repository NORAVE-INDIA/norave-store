import { LoadingScreen } from "@/components/layout/loading-screen";
import { HIS_LOOK } from "@/v2/looks/his-look";
import { LookbookSkeleton } from "@/v2/women/page-skeletons";

export default function Loading() {
  return (
    <LoadingScreen>
      <LookbookSkeleton photo={HIS_LOOK.wide} />
    </LoadingScreen>
  );
}
