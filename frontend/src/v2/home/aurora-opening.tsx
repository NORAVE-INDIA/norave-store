import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HatHero } from "@/components/brand/hat-hero";
import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown } from "@/components/shared/markdown";
import type { SectionCta, SectionOf } from "@/lib/api/sections";
import { lineWords, type Word } from "@/lib/markdown";
import { looksOf, type Season } from "@/lib/season";
import type { Side } from "@/lib/side/side";
import { cn } from "@/lib/utils";
import { PearlOpening } from "@/v2/women/season/pearl-opening";

import { PILL } from "../look";
import { SeasonSwitch } from "../season/season-switch";
import type { LedgePiece } from "../season/ledge-piece";
import { SeasonHat, SeasonWindow } from "../season/window";
import { AURORA_GRID, AURORA_WITH_HAT, HAT_BOX } from "./opening-skeleton";

/** Design 18 sets the headline's last word in italic; a headline that already has its own italic keeps it. */
export function lastWordItalic(words: Word[]): Word[] {
  if (words.length === 0 || words.some((w) => w.some((r) => r.em))) return words;
  return [...words.slice(0, -1), words[words.length - 1].map((r) => ({ ...r, em: true }))];
}

type Words = { heading: string; body: string; cta: SectionCta | null; className?: string };

/**
 * The home page's opening words in the Aurora look (design 18): the headline in the house headline face with its last
 * word in italic, the body, and the ink pill with a soft glow of the house red. Centred on a phone, left beside the hat.
 * No small line in a pill above them (owner, 9 Dec 2026): the brand's line, such as Estd 2026, sits under the logo.
 */
export function AuroraWords({ heading, body, cta, className }: Words) {
  return (
    <div data-opening-words className={cn("flex flex-col items-center gap-5 text-center md:items-start md:gap-6 md:text-left", className)}>
      {heading ? (
        <HeadingRise
          as="h1"
          immediate
          text={lastWordItalic(lineWords(heading))}
          // Solid ink, as before (owner, 8 Dec 2026): design 18's fade is left out.
          className="font-luxe text-[clamp(2.75rem,6.4vw,6rem)] leading-[0.96] font-light text-balance text-foreground"
        />
      ) : null}
      {body ? <Markdown text={body} className="max-w-md text-base leading-relaxed text-balance text-muted-foreground md:text-[1.05rem] md:text-pretty" /> : null}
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
 * The opening's words, with the season's own standing in while its look runs (W3). Their button goes where the hero's
 * does, or to the shop; the New Year's opens the piece picked for midnight (W5). Without a season these are the words alone.
 */
export function OpeningWords({ season, wrap, first, ...words }: Words & { season: Season; /** the place of the words in the grid */ wrap?: string; /** the midnight piece's page, when it is on the store */ first?: string | null }) {
  const looks = looksOf(season);
  if (looks.length === 0) return <AuroraWords {...words} className={cn(wrap, words.className)} />;
  const own = looks.map((look) => {
    const { headline, line, button } = season.words[look];
    return [look, <AuroraWords key={look} heading={headline} body={line} cta={{ label: button, href: (look === "new_year" && first) || (words.cta?.href ?? "/shop") }} className={words.className} />];
  });
  return <SeasonSwitch season={season} className={wrap} words={{ off: <AuroraWords {...words} />, ...Object.fromEntries(own) }} />;
}

/** Whether the opening becomes the lit window: it shows the hat, a look can run, and Mission Control lights the home page. */
export const hasWindow = (section: SectionOf<"hero">, season: Season) => section.hat && season.where.home && looksOf(season).length > 0;

/**
 * The home page's hero in the Aurora look: the words, and when the section asks for it the house hat on their right,
 * standing free on the sky as in today's store (owner, 8 Dec 2026). On a phone the hat comes first, above the words.
 * Without the hat the words stand centred, as design 18 sets them. No arrow down to the rail (owner, 10 Dec 2026).
 * The hat draws wider than its box, so the section clips it sideways, as today's store does. In season the hat stands in
 * a lit window behind the whole opening (W3), or the piece picked for its ledge does. On her front page strands of
 * pearls hang over the whole opening instead, with her hat or without it.
 */
export function AuroraOpening({ section, season, side = "men", piece, first }: { section: SectionOf<"hero">; season: Season; side?: Side; piece?: LedgePiece | null; first?: string | null }) {
  const { headline, body, cta, hat } = section;
  const hers = side === "women";
  const lit = !hers && hasWindow(section, season);
  const opening = (
    <section className={cn(AURORA_GRID, hat && AURORA_WITH_HAT)}>
      <OpeningWords
        season={season}
        first={first}
        heading={headline}
        body={body}
        cta={cta}
        wrap={hat ? "order-2 md:order-1" : undefined}
        className={hat ? undefined : "md:mx-auto md:max-w-4xl md:items-center md:text-center"}
      />
      {lit ? <SeasonHat season={season} /> : hat ? <HatHero className={HAT_BOX} /> : null}
    </section>
  );
  if (hers && season.where.home && looksOf(season).length > 0) return <PearlOpening season={season} hat={hat}>{opening}</PearlOpening>;
  return lit ? <SeasonWindow season={season} piece={piece}>{opening}</SeasonWindow> : opening;
}
