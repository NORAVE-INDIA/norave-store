import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HatHero } from "@/components/brand/hat-hero";
import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import type { SectionCta, SectionOf } from "@/lib/api/sections";
import { lineWords, type Word } from "@/lib/markdown";
import { cn } from "@/lib/utils";

import { LABEL, PILL } from "../look";
import { EdgeLight } from "./glass-light";
import { AURORA_GRID, AURORA_WITH_HAT, HAT_BOX } from "./opening-skeleton";
import { RailCue } from "./rail-cue";

/** Design 18 sets the headline's last word in italic; a headline that already has its own italic keeps it. */
export function lastWordItalic(words: Word[]): Word[] {
  if (words.length === 0 || words.some((w) => w.some((r) => r.em))) return words;
  return [...words.slice(0, -1), words[words.length - 1].map((r) => ({ ...r, em: true }))];
}

type Words = { eyebrow: string; heading: string; body: string; cta: SectionCta | null; className?: string };

/**
 * The home page's opening words in the Aurora look (design 18): the small line in a glass pill with the house diamond
 * and a light running round its edge, the headline in the house headline face with its last word in italic, the body, and the ink pill with a soft glow of the house red. Centred on a phone, left beside the hat.
 */
export function AuroraWords({ eyebrow, heading, body, cta, className }: Words) {
  return (
    <div data-opening-words className={cn("flex flex-col items-center gap-5 text-center md:items-start md:gap-6 md:text-left", className)}>
      {eyebrow ? (
        <p className={cn(LABEL, "relative inline-flex items-center gap-2.5 rounded-full bg-(--glass) px-4 py-2 text-foreground shadow-[inset_0_0_0_1px_var(--glass-line)] backdrop-blur-xl")}>
          <span aria-hidden className="size-1.5 rotate-45 bg-current" />
          <MarkdownLine text={eyebrow} />
          <EdgeLight />
        </p>
      ) : null}
      {heading ? (
        <HeadingRise
          as="h1"
          immediate
          text={lastWordItalic(lineWords(heading))}
          // Solid ink, as before (owner, 8 Dec 2026): design 18's fade is left out.
          className="font-luxe text-[clamp(2.75rem,6.4vw,6rem)] leading-[0.96] font-light text-balance text-foreground"
        />
      ) : null}
      {body ? <Markdown text={body} className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground md:text-[1.05rem]" /> : null}
      {cta ? (
        <Link href={cta.href} className={cn(PILL, "mt-1 shadow-[0_0_40px_-8px_color-mix(in_srgb,var(--highlight-fill)_55%,transparent)]")}>
          {cta.label}
          <ArrowRight aria-hidden strokeWidth={1.75} className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}

/**
 * The home page's hero in the Aurora look: the words, and when the section asks for it the house hat on their right,
 * standing free on the sky as in today's store (owner, 8 Dec 2026). On a phone the hat comes first, above the words.
 * Without the hat the words stand centred, as design 18 sets them. The arrow down to the rail waits at the foot of
 * the screen; only this opening has it, as the story reel and the photo keep their own button at the screen's foot.
 * The hat draws wider than its box, so the section clips it sideways, as today's store does.
 */
export function AuroraOpening({ section }: { section: SectionOf<"hero"> }) {
  const { eyebrow, headline, body, cta, hat } = section;
  return (
    <section className={cn(AURORA_GRID, hat && AURORA_WITH_HAT)}>
      <AuroraWords
        eyebrow={eyebrow}
        heading={headline}
        body={body}
        cta={cta}
        className={hat ? "order-2 md:order-1" : "md:mx-auto md:max-w-4xl md:items-center md:text-center"}
      />
      {hat ? <HatHero className={HAT_BOX} /> : null}
      <RailCue />
    </section>
  );
}
