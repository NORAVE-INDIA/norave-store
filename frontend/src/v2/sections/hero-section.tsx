import { HatHero } from "@/components/brand/hat-hero";
import type { SectionOf } from "@/lib/api/sections";
import { cn } from "@/lib/utils";

import { SectionWords } from "./section-words";

/**
 * A hero in the new store (Phase 19d2): its words, and the 3D hat in a rounded card beside them on a computer (first on
 * a phone) when the section asks for it. No ink field: the new store's opening is quiet paper.
 */
export function HeroSection({ section, level = "h1", hat = false }: { section: SectionOf<"hero">; level?: "h1" | "h2"; hat?: boolean }) {
  const { eyebrow, headline, body, cta } = section;
  return (
    <section className={cn("container-page grid items-center gap-6 py-10 md:py-16", hat && "md:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] md:gap-14")}>
      <SectionWords eyebrow={eyebrow} heading={headline} body={body} cta={cta} level={level} big={level === "h1"} />
      {hat ? (
        // The hat draws 22% wider than its box on each side, so its box stays well inside the card and the brim is never cut.
        <div className="order-first grid place-items-center overflow-hidden rounded-card bg-surface py-10 shadow-lift md:order-none md:py-14">
          <HatHero className="size-52 sm:size-64 md:size-[17rem]" />
        </div>
      ) : null}
    </section>
  );
}
