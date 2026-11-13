import { HomeIntroSkeleton } from "@/features/home/home-intro";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * First paint while the shell content loads: header, page and footer shapes. Without the intro it fits any page,
 * for the wait while picked fonts load.
 */
export function ShellSkeleton({ intro = true }: { intro?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="border-b border-border">
        <div className="container-page grid h-16 grid-cols-[2.75rem_1fr_2.75rem] items-center md:hidden">
          <Skeleton className="size-6" />
          <Skeleton className="mx-auto h-4 w-24" />
        </div>
        <div className="container-page hidden flex-col items-center gap-4 pt-7 pb-5 md:flex">
          <Skeleton className="size-2 rotate-45" />
          <Skeleton className="h-5 w-40" />
          <div className="mt-2 flex gap-12">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-3 w-14" />
            ))}
          </div>
        </div>
      </div>
      {intro ? (
        <HomeIntroSkeleton />
      ) : (
        <div className="container-page grid gap-4 py-14">
          <Skeleton className="h-9 w-3/5 max-w-lg" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className={cn("h-3 max-w-2xl", skeletonWidth(i))} />
          ))}
        </div>
      )}
      <div className="mt-auto border-t border-border">
        <div className="container-page grid gap-3 py-14">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className={cn("h-3 max-w-xs", skeletonWidth(i))} />
          ))}
        </div>
      </div>
    </div>
  );
}
