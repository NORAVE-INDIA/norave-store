import Link from "next/link";

import { FadeUp } from "@/components/shared/fade-up";
import { Ornament } from "@/components/shared/ornament";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { Site } from "@/lib/api/site";
import { cn } from "@/lib/utils";

/** The home page opening statement, until the section builder arrives (S7). */
export function HomeIntro({ home }: { home: Site["home"] }) {
  return (
    <section className="container-page flex min-h-[calc(100dvh-10rem)] flex-col items-center justify-center py-20 text-center md:min-h-[calc(100dvh-14rem)]">
      <FadeUp className="flex max-w-4xl flex-col items-center">
        {home.eyebrow ? (
          <p className="tracking-label mb-8 text-[0.7rem] uppercase text-muted-foreground">{home.eyebrow}</p>
        ) : null}
        <h1 className="font-display text-[clamp(2.5rem,9vw,6rem)] leading-[1.05] text-balance text-ink">
          {home.headline}
        </h1>
      </FadeUp>
      <FadeUp delay={0.25} className="mt-10 flex flex-col items-center gap-8">
        <Ornament />
        {home.body ? <p className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground">{home.body}</p> : null}
        {home.cta ? (
          <Link
            href={home.cta.href}
            className="tracking-label inline-flex min-h-12 items-center border border-foreground px-8 text-xs uppercase text-foreground transition-colors duration-(--duration-base) hover:bg-foreground hover:text-background"
          >
            {home.cta.label}
          </Link>
        ) : null}
      </FadeUp>
    </section>
  );
}

/** Loading placeholder with the same shape as HomeIntro. */
export function HomeIntroSkeleton() {
  return (
    <section
      aria-busy
      aria-label="Loading"
      className="container-page flex min-h-[calc(100dvh-10rem)] flex-col items-center justify-center gap-5 py-20 md:min-h-[calc(100dvh-14rem)]"
    >
      <Skeleton className="mb-3 h-3 w-24" />
      <Skeleton className={cn("h-11 max-w-3xl sm:h-20", skeletonWidth(1))} />
      <Skeleton className={cn("h-11 max-w-2xl sm:h-20", skeletonWidth(0))} />
      <Skeleton className={cn("mt-8 h-4 max-w-sm", skeletonWidth(2))} />
    </section>
  );
}
