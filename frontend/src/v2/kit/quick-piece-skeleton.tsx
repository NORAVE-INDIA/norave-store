import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";

/**
 * The loading view of a piece opened from the rail (quick-piece.tsx): two lines of words, a row of size chips and the
 * button, as the loaded block lays them out. Its own file, so the rail can show it while that block's code arrives.
 */
export function QuickPieceSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-6">
      <div className="grid gap-2">
        {[0, 1].map((i) => (
          <Skeleton key={i} className={`h-3.5 rounded-full ${skeletonWidth(i + 1)}`} />
        ))}
      </div>
      <Skeleton className="h-6 w-24 rounded-full" />
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-11 w-14 rounded-full" />
        ))}
      </div>
      <Skeleton className="h-12 w-full rounded-full" />
    </div>
  );
}
