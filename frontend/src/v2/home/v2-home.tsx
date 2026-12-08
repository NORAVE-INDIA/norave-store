import { featuredCards, SectionList } from "@/components/sections/section-list";
import { FEATURED_BUTTON } from "@/features/home/featured-product";
import { stockLabel, stockToShow } from "@/features/products/stock-label";
import { loadProducts } from "@/lib/api/products-load";
import type { Section } from "@/lib/api/sections";
import type { Site } from "@/lib/api/site";
import { lineWords, plainLine } from "@/lib/markdown";
import { shownFeatured } from "@/lib/sections/needs";
import { V2_DRAW } from "@/v2/sections/draw";

import { AuroraOpening, AuroraWords } from "./aurora-opening";
import { GlassLight } from "./glass-light";
import { openingOf, railAfterOpening, type Reel } from "./opening";
import { OPENING_GRID } from "./opening-skeleton";
import { GlassPromises } from "./promise-row";
import { type StoryPiece, StoryReel } from "./story-reel";

/** The reel's pieces in Mission Control's order, each once, leaving out any without a photo. */
async function storyPieces(reel: Reel): Promise<StoryPiece[]> {
  const cards = shownFeatured(reel.featured, await featuredCards(reel.featured, await loadProducts()));
  const seen = new Set<string>();
  return reel.featured.flatMap((f) => {
    const c = cards.get(f.product_slug);
    if (!c?.image || seen.has(c.slug)) return [];
    seen.add(c.slug);
    const label = stockLabel(stockToShow(c.sell_state, c.stock));
    return [{ slug: c.slug, name: c.name, image: c.image, price_paise: c.price_paise, mrp_paise: c.mrp_paise, label, button: f.button_label || FEATURED_BUTTON }];
  });
}

/**
 * The new store's home page body (Phase 19d): the opening (the story reel, or a hero or photo on its own), the promise
 * row, the trending rail right after them, then the rest in Mission Control's order. The opening and the promises
 * take design 18's glass (owner, 8 Dec 2026) on the page's own colour, the hat free on the words' right. The hat opening's arrow
 * glides down to the rail. Drawn by the home page and by
 * the draft preview when the draft's design switch shows the new store. `page` as SectionList takes it (empty in a preview).
 */
export async function V2Home({ site, sections, page }: { site: Site; sections: Section[]; page: string }) {
  const { reel, size } = openingOf(sections);
  const ordered = railAfterOpening(sections, size);
  const pieces = reel ? await storyPieces(reel) : [];
  const list = { sections: ordered, page, notify: site.notify, draw: V2_DRAW };
  const hero = !reel && size === 1 && ordered[0].type === "hero" ? ordered[0] : null;

  return (
    <>
      <GlassLight />
      {reel && pieces.length > 0 ? (
        <div className={OPENING_GRID}>
          {reel.hero ? <AuroraWords eyebrow={reel.hero.eyebrow} heading={reel.hero.headline} body={reel.hero.body} cta={reel.hero.cta} /> : null}
          <StoryReel
            pieces={pieces}
            label={reel.hero ? plainLine(lineWords(reel.hero.headline)) : pieces[0].name}
            // On a phone the reel comes first so the whole card sits above the dock; the words still come first when read aloud.
            className={reel.hero ? "order-first md:order-none" : "md:col-span-2 md:mx-auto md:w-full md:max-w-md"}
          />
        </div>
      ) : hero ? (
        <AuroraOpening section={hero} />
      ) : (
        <SectionList {...list} to={size} />
      )}
      <GlassPromises words={site.frame} />
      <SectionList {...list} from={size} />
    </>
  );
}
