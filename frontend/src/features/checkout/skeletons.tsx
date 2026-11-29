import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** The order card while checkout loads: a photo beside each piece's lines, then the total. */
function OrderCardSkeleton() {
  return (
    <div className="hidden flex-col gap-5 bg-surface px-8 py-9 md:flex">
      <Skeleton className="h-3 w-28 rounded-sm" />
      {[0, 1].map((i) => (
        <div key={i} className="grid grid-cols-[84px_1fr] gap-4">
          <Skeleton className="h-[105px] w-[84px] rounded-none" />
          <div className="flex flex-col gap-2 pt-1">
            <Skeleton className={cn("h-5 rounded-sm", skeletonWidth(i * 3))} />
            <Skeleton className={cn("h-3.5 rounded-sm", skeletonWidth(i * 3 + 1))} />
            <Skeleton className={cn("h-3 rounded-sm", skeletonWidth(i * 3 + 2))} />
          </div>
        </div>
      ))}
      <Skeleton className="mt-2 h-8 w-full rounded-sm" />
    </div>
  );
}

/**
 * Checkout and the order page while they load: the steps or lines on the left, the summary on the right. Checkout
 * passes photos, so its right side mirrors the order card with a photo beside each piece.
 */
export function CheckoutSkeleton({ rows = 3, photos = false }: { rows?: number; photos?: boolean }) {
  if (photos) {
    return (
      <div aria-hidden className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] md:gap-16 lg:gap-24">
        <div className="flex flex-col gap-10">
          <Skeleton className="h-6 max-w-md rounded-sm" />
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex flex-col gap-4 border-t border-border pt-8">
              <Skeleton className={cn("h-3 max-w-32 rounded-sm", skeletonWidth(i * 2))} />
              <Skeleton className={cn("h-5 rounded-sm", skeletonWidth(i * 2 + 1))} />
              <Skeleton className={cn("h-4 rounded-sm", skeletonWidth(i * 2 + 2))} />
            </div>
          ))}
        </div>
        <OrderCardSkeleton />
      </div>
    );
  }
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
