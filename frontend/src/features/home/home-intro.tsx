import Link from "next/link";

import { HatHero } from "@/components/brand/hat-hero";
import { InkHero } from "@/components/brand/ink-hero";
import { PhotoPlate } from "@/components/brand/photo-plate";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { Ornament } from "@/components/shared/ornament";
import { Reveal } from "@/components/shared/reveal";
import { RevealText } from "@/components/shared/reveal-text";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { Site } from "@/lib/api/site";
import { lineWords } from "@/lib/markdown";
import { cn } from "@/lib/utils";

const SECTION = "container-page relative grid min-h-[calc(100dvh-10rem)] items-center gap-6 py-14 md:min-h-[calc(100dvh-14rem)] md:grid-cols-[1.05fr_1fr] md:gap-10";

/**
 * The home page opening, until the section builder arrives (S7): the words
 * from Mission Control rising word by word beside the house hat sculpted in
 * 3D, over a faint field of ink, then the hero photograph when Mission
 * Control has published one.
 */
export function HomeIntro({ home }: { home: Site["home"] }) {
  return (
    <>
      <section className="relative isolate overflow-hidden">
        <InkHero className="absolute inset-0 -z-10" />
        <div className={SECTION}>
          <div className="order-2 flex flex-col items-center text-center md:order-1 md:items-start md:text-left">
            {home.eyebrow ? (
              <Reveal immediate className="mb-6">
                <p className="tracking-label text-[0.7rem] uppercase text-muted-foreground">
                  <MarkdownLine text={home.eyebrow} />
                </p>
              </Reveal>
            ) : null}
            <RevealText as="h1" text={lineWords(home.headline)} delay={0.15} className="font-luxe text-[clamp(2.75rem,8vw,6.25rem)] leading-[0.98] font-light text-balance text-ink" />
            <Reveal immediate delay={0.7}>
              <Ornament className="mt-8 md:justify-start" />
            </Reveal>
            {home.body ? (
              <Reveal immediate delay={0.85}>
                <Markdown text={home.body} className="mt-8 max-w-md text-base leading-relaxed text-pretty text-muted-foreground" />
              </Reveal>
            ) : null}
            {home.cta ? (
              <Reveal immediate delay={1}>
                <Link
                  href={home.cta.href}
                  className="tracking-label mt-10 inline-flex min-h-12 items-center border border-foreground px-8 text-xs uppercase text-foreground transition-colors duration-(--duration-base) hover:bg-foreground hover:text-background"
                >
                  {home.cta.label}
                </Link>
              </Reveal>
            ) : null}
          </div>
          <HatHero className="order-1 mx-auto size-72 sm:size-96 md:order-2 md:size-[min(36rem,44vw)]" />
        </div>
      </section>
      {home.hero ? (
        <PhotoPlate image={home.hero.image} alt={home.hero.alt} focus={home.hero.focus} eyebrow={home.eyebrow ? <MarkdownLine text={home.eyebrow} /> : undefined} line={home.body.trim() ? <Markdown text={home.body} /> : undefined} className="h-[70vh] min-h-96" />
      ) : null}
    </>
  );
}

/** Loading placeholder with the same shape as HomeIntro. */
export function HomeIntroSkeleton() {
  return (
    <section aria-busy aria-label="Loading" className={SECTION}>
      <div className="order-2 flex flex-col items-center gap-5 md:order-1 md:items-start">
        <Skeleton className="mb-3 h-3 w-24" />
        <Skeleton className={cn("h-11 max-w-3xl sm:h-20", skeletonWidth(1))} />
        <Skeleton className={cn("h-11 max-w-2xl sm:h-20", skeletonWidth(0))} />
        <Skeleton className={cn("mt-8 h-4 max-w-sm", skeletonWidth(2))} />
      </div>
      <Skeleton className="order-1 mx-auto size-72 rounded-full sm:size-96 md:order-2 md:size-[min(36rem,44vw)]" />
    </section>
  );
}
