import { LoadingScreen } from "@/components/layout/loading-screen";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { V2_COLLECTIONS } from "@/v2/collections/list";

/** The page of every collection while it loads: the title and the rounded cards, in the page's own grid, a screen tall. */
export default function Loading() {
  return (
    <LoadingScreen>
      <div aria-busy aria-label="Loading collections" className={V2_COLLECTIONS.page}>
        <Skeleton className={cn("h-14 rounded-full", skeletonWidth(1))} />
        <ul className={V2_COLLECTIONS.grid}>
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i}>
              <Skeleton className="aspect-[4/5] w-full rounded-card" />
            </li>
          ))}
        </ul>
      </div>
    </LoadingScreen>
  );
}
