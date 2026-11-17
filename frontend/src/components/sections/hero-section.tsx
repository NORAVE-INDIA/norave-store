import { HatHero } from "@/components/brand/hat-hero";
import { InkHero } from "@/components/brand/ink-hero";
import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { Ornament } from "@/components/shared/ornament";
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
            <p className="tracking-label mb-6 text-[0.7rem] uppercase text-muted-foreground">
              <MarkdownLine text={eyebrow} />
            </p>
          ) : null}
          {headline ? <HeadingRise as={level} immediate text={lineWords(headline)} delay={0.1} className="font-luxe text-[clamp(2.75rem,8vw,6.25rem)] leading-[0.98] font-light text-balance text-ink" /> : null}
          <Ornament className={cn("mt-8", hat && "md:justify-start")} />
          {body ? (
            <Markdown text={body} className="mt-8 max-w-md text-base leading-relaxed text-pretty text-muted-foreground" />
          ) : null}
          {cta ? (
            <SectionCta cta={cta} />
          ) : null}
        </div>
        {hat ? <HatHero className="order-1 mx-auto size-72 sm:size-96 md:order-2 md:size-[min(36rem,44vw)]" /> : null}
      </div>
    </section>
  );
}

/**
 * Holds the hero's space while the home page loads, with nothing drawn in it: no grey bars where the headline will
 * rise and no grey circle where the hat goes (owner rule, 2026-11-15). The headline has its own opening and the hat
 * has its ink drawing, so a placeholder here would only flash before them.
 */
export function HeroSkeleton() {
  return (
    <section aria-busy aria-label="Loading" className={cn(SECTION, WITH_HAT)}>
      <div className="order-2 md:order-1" />
      <div aria-hidden className="order-1 mx-auto size-72 sm:size-96 md:order-2 md:size-[min(36rem,44vw)]" />
    </section>
  );
}
