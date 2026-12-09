import { HatHero } from "@/components/brand/hat-hero";
import type { SectionOf } from "@/lib/api/sections";
import { cn } from "@/lib/utils";

import { CARD_HEIGHT, OPENING_GRID } from "../home/opening-skeleton";
import { SectionWords } from "./section-words";

/**
 * A hero in the new store (Phase 19d2): its words, and when the section asks for it the 3D hat in the same tall rounded
 * card and grid as the story reel (first on a phone), so the opening has one shape and its loading state fits it. No
 * ink field: the new store's opening is quiet paper.
 */
export function HeroSection({ section, level = "h1", hat = false }: { section: SectionOf<"hero">; level?: "h1" | "h2"; hat?: boolean }) {
  const { eyebrow, headline, body, cta } = section;
  const words = <SectionWords eyebrow={eyebrow} heading={headline} body={body} cta={cta} level={level} big={level === "h1"} />;
  if (!hat) return <section className="container-page py-10 md:py-16">{words}</section>;
  return (
    <section className={cn(OPENING_GRID, "pb-10 md:pb-16")}>
      {words}
      {/* The hat draws 22% wider than its box on each side, so its box stays well inside the card and the brim is never cut. */}
      <div className={cn(CARD_HEIGHT, "order-first grid place-items-center overflow-hidden rounded-card bg-surface shadow-lift md:order-none")}>
        <HatHero className="size-60 sm:size-64 md:size-[17rem]" />
      </div>
    </section>
  );
}
