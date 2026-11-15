import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Holds a content page's space while it loads: a title and a few lines of text. */
export function PageSkeleton() {
  return (
    <div aria-busy aria-label="Loading" className="container-page grid gap-4 py-14">
      <Skeleton className="h-9 w-3/5 max-w-lg" />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className={cn("h-3 max-w-2xl", skeletonWidth(i))} />
      ))}
    </div>
  );
}
