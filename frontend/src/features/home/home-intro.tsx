import Link from "next/link";

import { PhotoPlate } from "@/components/brand/photo-plate";
import { Sculpture } from "@/components/brand/sculpture";
import { FadeUp } from "@/components/shared/fade-up";
import { Ornament } from "@/components/shared/ornament";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { Site } from "@/lib/api/site";
import { cn } from "@/lib/utils";

/**
 * The home page opening, until the section builder arrives (S7): the words from
 * Mission Control beside a slowly turning western hat drawn in contour slices,
 * then the hero photograph when Mission Control has published one.
 */
export function HomeIntro({ home }: { home: Site["home"] }) {
  return (
    <>
      <section className="container-page grid min-h-[calc(100dvh-10rem)] items-center gap-6 py-14 md:min-h-[calc(100dvh-14rem)] md:grid-cols-[1.05fr_1fr] md:gap-10">
        <FadeUp className="order-2 flex flex-col items-center text-center md:order-1 md:items-start md:text-left">
          {home.eyebrow ? <p className="tracking-label mb-6 text-[0.7rem] uppercase text-muted-foreground">{home.eyebrow}</p> : null}
          <h1 className="font-luxe text-[clamp(2.75rem,8vw,6.25rem)] leading-[0.98] font-light text-balance text-ink">{home.headline}</h1>
          <Ornament className="mt-8 md:justify-start" />
          {home.body ? <p className="mt-8 max-w-md text-base leading-relaxed text-pretty text-muted-foreground">{home.body}</p> : null}
          {home.cta ? (
            <Link
              href={home.cta.href}
              className="tracking-label mt-10 inline-flex min-h-12 items-center border border-foreground px-8 text-xs uppercase text-foreground transition-colors duration-(--duration-base) hover:bg-foreground hover:text-background"
            >
              {home.cta.label}
            </Link>
          ) : null}
        </FadeUp>
        <Sculpture shape="hat" className="order-1 mx-auto size-64 sm:size-80 md:order-2 md:size-[min(34rem,42vw)]" />
      </section>
      {home.hero ? (
        <PhotoPlate image={home.hero.image} alt={home.hero.alt} focus={home.hero.focus} eyebrow={home.eyebrow} line={home.body || undefined} className="h-[70vh] min-h-96" />
      ) : null}
    </>
  );
}

/** Loading placeholder with the same shape as HomeIntro. */
export function HomeIntroSkeleton() {
  return (
    <section
      aria-busy
      aria-label="Loading"
      className="container-page grid min-h-[calc(100dvh-10rem)] items-center gap-6 py-14 md:min-h-[calc(100dvh-14rem)] md:grid-cols-[1.05fr_1fr] md:gap-10"
    >
      <div className="order-2 flex flex-col items-center gap-5 md:order-1 md:items-start">
        <Skeleton className="mb-3 h-3 w-24" />
        <Skeleton className={cn("h-11 max-w-3xl sm:h-20", skeletonWidth(1))} />
        <Skeleton className={cn("h-11 max-w-2xl sm:h-20", skeletonWidth(0))} />
        <Skeleton className={cn("mt-8 h-4 max-w-sm", skeletonWidth(2))} />
      </div>
      <Skeleton className="order-1 mx-auto size-64 rounded-full sm:size-80 md:order-2 md:size-[min(34rem,42vw)]" />
    </section>
  );
}
