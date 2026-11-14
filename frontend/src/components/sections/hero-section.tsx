import { HatHero } from "@/components/brand/hat-hero";
import { InkHero } from "@/components/brand/ink-hero";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { Ornament } from "@/components/shared/ornament";
import { Reveal } from "@/components/shared/reveal";
import { RevealText } from "@/components/shared/reveal-text";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { SectionOf } from "@/lib/api/sections";
import { lineWords } from "@/lib/markdown";
import { cn } from "@/lib/utils";

import { SectionCta } from "./section-cta";

const SECTION = "container-page relative grid min-h-[calc(100dvh-10rem)] items-center gap-6 py-14 md:min-h-[calc(100dvh-14rem)] md:gap-10";
const LATER = "container-page relative grid min-h-[50dvh] items-center gap-6 py-14 md:gap-10";
const WITH_HAT = "md:grid-cols-[1.05fr_1fr]";

type Props = {
  section: SectionOf<"hero">;
  /** The page's own title is the first hero's headline; any later hero is a second level heading. */
  level?: "h1" | "h2";
  /** Whether this hero shows the 3D hat. The page allows one at a time, so the list decides. */
  hat?: boolean;
  /** Only the first hero fills the screen and carries the ink field. Later ones are shorter and plain. */
  first?: boolean;
};

/**
 * The opening of a page: the words from Mission Control rising word by word, over a faint field of ink, beside
 * the house hat sculpted in 3D when the section asks for it.
 */
export function HeroSection({ section, level = "h1", hat = false, first = true }: Props) {
  const { eyebrow, headline, body, cta } = section;
  return (
    <section className="relative isolate overflow-hidden">
      {first ? <InkHero className="absolute inset-0 -z-10" /> : null}
      <div className={cn(first ? SECTION : LATER, hat && WITH_HAT)}>
        <div className={cn("flex flex-col items-center text-center", hat ? "order-2 md:order-1 md:items-start md:text-left" : "mx-auto max-w-4xl")}>
          {eyebrow ? (
            <Reveal immediate className="mb-6">
              <p className="tracking-label text-[0.7rem] uppercase text-muted-foreground">
                <MarkdownLine text={eyebrow} />
              </p>
            </Reveal>
          ) : null}
          {headline ? <RevealText as={level} text={lineWords(headline)} delay={0.15} className="font-luxe text-[clamp(2.75rem,8vw,6.25rem)] leading-[0.98] font-light text-balance text-ink" /> : null}
          <Reveal immediate delay={0.7}>
            <Ornament className={cn("mt-8", hat && "md:justify-start")} />
          </Reveal>
          {body ? (
            <Reveal immediate delay={0.85}>
              <Markdown text={body} className="mt-8 max-w-md text-base leading-relaxed text-pretty text-muted-foreground" />
            </Reveal>
          ) : null}
          {cta ? (
            <Reveal immediate delay={1}>
              <SectionCta cta={cta} />
            </Reveal>
          ) : null}
        </div>
        {hat ? <HatHero className="order-1 mx-auto size-72 sm:size-96 md:order-2 md:size-[min(36rem,44vw)]" /> : null}
      </div>
    </section>
  );
}

/** Loading placeholder with the same shape as the hero with its hat. */
export function HeroSkeleton() {
  return (
    <section aria-busy aria-label="Loading" className={cn(SECTION, WITH_HAT)}>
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
