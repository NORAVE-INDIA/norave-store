import { PageSkeleton } from "@/components/layout/page-skeleton";
import { InlineScript } from "@/components/shared/inline-script";
import { Skeleton } from "@/components/ui/skeleton";
import { herAddressScript } from "@/lib/side/side";

import { type Accent, v2CSS } from "../palette";
import { WALL } from "../women/wall/rest";

const ROUND = "size-11.5 rounded-full";

/**
 * The new store's first paint (Phase 19c): its header (round buttons, the lockup, the category words), the page's first
 * rounded card, and the phone dock, already in the new store's paper so nothing changes colour when the page arrives.
 * Without the intro it fits any page, for the wait while picked fonts load. Before the site is known the default
 * accent stands in; inside the frame it is the site's, so the page's own colours are never painted over.
 */
export function V2ShellSkeleton({ intro = true, accent = "red" }: { intro?: boolean; accent?: Accent }) {
  return (
    <div data-store="v2" role="status" aria-busy aria-label="Loading" className="flex min-h-dvh flex-col">
      <style>{v2CSS(accent)}</style>
      {/* An address on the women's side opens in her colours before the store has answered; the rest waits for the site. */}
      <InlineScript html={herAddressScript} />
      <div aria-hidden className={WALL} />
      <div className="border-b border-border">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-(--gutter) pt-3.5 pb-2 md:pt-5 md:pb-3">
          <Skeleton className={ROUND} />
          <div className="flex flex-col items-center gap-1.5">
            <Skeleton className="size-1.5 rotate-45 md:size-2" />
            <Skeleton className="h-4 w-24 rounded-full md:h-5 md:w-36" />
            {/* the brand's tagline under the lockup (Estd 2026, owner 9 Dec 2026) */}
            <Skeleton className="h-2 w-14 rounded-full md:h-2.5 md:w-16" />
          </div>
          <div className="flex justify-end gap-2">
            <Skeleton className={ROUND} />
            <Skeleton className={`${ROUND} hidden md:block`} />
            <Skeleton className={`${ROUND} hidden md:block`} />
          </div>
        </div>
        <div className="flex h-11 items-center gap-6 px-(--gutter) md:justify-center md:gap-10">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-2.5 w-16 rounded-full" />
          ))}
        </div>
      </div>
      {intro ? <Skeleton className="mx-(--gutter) mt-3 h-[min(calc(100svh-12rem),48rem)] min-h-[26rem] rounded-card" /> : <PageSkeleton />}
      <div className="fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] mx-auto flex w-max gap-1 rounded-full border border-border bg-card/75 p-1.5 md:hidden">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-14 rounded-full" />
        ))}
      </div>
    </div>
  );
}
