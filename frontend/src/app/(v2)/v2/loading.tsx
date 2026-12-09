import { LoadingScreen } from "@/components/layout/loading-screen";
import { OpeningSkeleton } from "@/v2/home/opening-skeleton";

/** The new home page while it loads: its opening's shape, held a screen tall like every loading state. */
export default function Loading() {
  return (
    <LoadingScreen>
      <OpeningSkeleton />
    </LoadingScreen>
  );
}
