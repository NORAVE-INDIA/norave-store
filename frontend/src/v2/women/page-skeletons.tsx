import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { HER_TITLE } from "./kit";
import { HER_PAGE, HER_PAGE_TITLE } from "./page-look";

/** The page's name and the line under it, in the middle, at the size they arrive in. */
function Head() {
  return (
    <div className="flex flex-col items-center">
      <Skeleton className={cn(HER_PAGE_TITLE, HER_TITLE, "w-72 max-w-full rounded-full")}>&nbsp;</Skeleton>
      <Skeleton className="mt-5 h-4 w-64 max-w-full rounded-full" />
    </div>
  );
}

/** A Lookbook while it loads: the name and the first look across the page. `photo` is the shape its photos are cut in, her curve unless told. */
export function LookbookSkeleton({ photo = "[clip-path:url(#her-curve)] md:[clip-path:url(#her-curve-wide)]" }: { photo?: string }) {
  return (
    <div aria-busy aria-label="Loading the Lookbook" className={cn(HER_PAGE, "gap-20 md:gap-32")}>
      <Head />
      <div className="grid gap-y-8 md:grid-cols-12 md:gap-x-6">
        <Skeleton className={cn("aspect-[6/5] w-full md:col-span-12 md:aspect-video", photo)} />
        <div className="flex flex-col gap-4 md:col-span-5">
          <Skeleton className="h-12 w-3/4 rounded-full" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className={cn("h-4 rounded-full", skeletonWidth(i))} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Her Journal while it loads: the name, the newest story's cover and the index under it. */
export function HerJournalSkeleton() {
  return (
    <div aria-busy aria-label="Loading the Journal" className={cn(HER_PAGE, "gap-10 md:gap-14")}>
      <Head />
      <Skeleton className="aspect-square w-full [clip-path:url(#her-curve)] md:aspect-[16/9] md:[clip-path:url(#her-curve-wide)]" />
      <div className="rounded-[1.6rem] bg-(--plate) px-4 md:mt-14 md:px-8">
        {[0, 1].map((i) => (
          <div key={i} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-4 py-4 md:grid-cols-[8rem_minmax(0,1fr)] md:gap-8 md:py-6">
            <Skeleton className="aspect-[3/4] [clip-path:url(#her-curve)]" />
            <div className="flex flex-col gap-3">
              <Skeleton className={cn("h-7 rounded-full", skeletonWidth(i))} />
              <Skeleton className={cn("h-3.5 rounded-full", skeletonWidth(i + 2))} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
