import { LoadingScreen } from "@/components/layout/loading-screen";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { JOURNAL } from "@/features/pages/journal-look";
import { cn } from "@/lib/utils";

/** The Journal while it loads: the title and the stories in the page's own grid. */
export default function Loading() {
  return (
    <LoadingScreen>
      <div aria-busy aria-label="Loading" className={JOURNAL.page}>
        <Skeleton className="h-14 w-3/5 max-w-sm v2:rounded-full" />
        <Skeleton className="mt-6 h-5 w-4/5 max-w-[30rem] v2:rounded-full" />
        <ul className={JOURNAL.grid}>
          {[0, 1, 2].map((i) => (
            <li key={i}>
              <Skeleton className={cn("w-full", JOURNAL.cover)} />
              <Skeleton className="mt-5 h-3 w-24" />
              <Skeleton className={cn("mt-4 h-7", skeletonWidth(i))} />
              <Skeleton className={cn("mt-4 h-3", skeletonWidth(i + 1))} />
              <Skeleton className={cn("mt-2 h-3", skeletonWidth(i + 2))} />
            </li>
          ))}
        </ul>
      </div>
    </LoadingScreen>
  );
}
