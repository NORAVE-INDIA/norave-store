import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Checkout and the order page while they load: the steps or lines on the left, the summary on the right. */
export function CheckoutSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-16">
      <div className="flex flex-col gap-12">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex flex-col gap-4 border-t border-border pt-6">
            <Skeleton className={cn("h-3 max-w-32 rounded-sm", skeletonWidth(i * 2))} />
            <Skeleton className={cn("h-5 rounded-sm", skeletonWidth(i * 2 + 1))} />
            <Skeleton className={cn("h-4 rounded-sm", skeletonWidth(i * 2 + 2))} />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4 border-t border-border pt-6">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className={cn("h-4 rounded-sm", skeletonWidth(i + 3))} />
        ))}
      </div>
    </div>
  );
}
