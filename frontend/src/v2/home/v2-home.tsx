import { featuredCards, SectionList } from "@/components/sections/section-list";
import { FEATURED_BUTTON } from "@/features/home/featured-product";
import { loadCutout, loadProduct, loadProducts } from "@/lib/api/products-load";
import type { Section } from "@/lib/api/sections";
import type { Site } from "@/lib/api/site";
import { lineWords, plainLine } from "@/lib/markdown";
import { looksOf, type Season, seasonFor } from "@/lib/season";
import { shownFeatured } from "@/lib/sections/needs";
import { hisSide, type Side } from "@/lib/side/side";
import { V2_DRAW } from "@/v2/sections/draw";
import { HER_DRAW } from "@/v2/women/home-sections";

import type { LedgePiece } from "../season/ledge-piece";
import { AuroraOpening, hasWindow, OpeningWords } from "./aurora-opening";
import { openingOf, railAfterOpening, type Reel } from "./opening";
import { OPENING_GRID } from "./opening-skeleton";
import { type StoryPiece, StoryReel } from "./story-reel";

/** The reel's pieces in Mission Control's order, each once, leaving out any without a photo. */
async function storyPieces(reel: Reel): Promise<StoryPiece[]> {
  const cards = shownFeatured(reel.featured, await featuredCards(reel.featured, await loadProducts()));
  const seen = new Set<string>();
  return reel.featured.flatMap((f) => {
    const c = cards.get(f.product_slug);
    if (!c?.image || seen.has(c.slug)) return [];
    seen.add(c.slug);
    return [
      {
        slug: c.slug,
        name: c.name,
        image: c.image,
        price_paise: c.price_paise,
        mrp_paise: c.mrp_paise,
        stock: c.stock,
        sell_state: c.sell_state,
        offer_ends_at: c.offer_ends_at,
        button: f.button_label || FEATURED_BUTTON,
      },
    ];
  });
}

/** The piece Mission Control stands on the window's ledge, or null for the house hat. */
async function ledgePiece(slug: string): Promise<LedgePiece | null> {
  const cutout = slug ? await loadCutout(slug) : null;
  return cutout && { ...cutout, slug };
}

/** The page of the piece the New Year's button opens (W5): only with the midnight switch on, the piece on the store, and not a men's piece on her side. */
async function firstPiece(season: Season, side: Side): Promise<string | null> {
  const { on, product } = season.midnight;
  if (!on || !product || !looksOf(season).includes("new_year")) return null;
  const found = await loadProduct(product);
  return found.state === "ready" && !(side === "women" && found.product.made_for === "men") ? `/products/${product}` : null;
}

/**
 * The new store's home page body (Phase 19d): the opening (the story reel, or a hero or photo on its own), the trending
 * rail right after it, then the rest in Mission Control's order. The opening takes design 18's look (owner, 8 Dec 2026)
 * on the page's own colour, the hat free on the words' right; the promise row is not on the home page (owner, 8 Dec 2026). The hat opening's arrow
 * glides down to the rail. Drawn by the home page and by
 * the draft preview when the draft's design switch shows the new store. `page` as SectionList takes it (empty in a preview).
 * Her front page (`side` women) has the same opening with her own sections after it, and in season her own words and pearls.
 */
export async function V2Home({ site, sections, page, side = "men" }: { site: Site; sections: Section[]; page: string; side?: Side }) {
  const hers = side === "women";
  const season = seasonFor(site.season, side);
  const { reel, size } = openingOf(sections);
  const ordered = railAfterOpening(sections, size);
  const pieces = reel ? await storyPieces(reel) : [];
  const list = { sections: ordered, page, notify: site.notify, draw: hers ? HER_DRAW : V2_DRAW, side: hers ? side : hisSide(site.women.state) };
  const hero = !reel && size === 1 && ordered[0].type === "hero" ? ordered[0] : null;
  const [piece, first] = await Promise.all([hero && hasWindow(hero, season) ? ledgePiece(season.ledge) : null, reel?.hero || hero ? firstPiece(season, side) : null]);

  return (
    <>
      {reel && pieces.length > 0 ? (
        <div className={OPENING_GRID}>
          {reel.hero ? <OpeningWords season={season} first={first} heading={reel.hero.headline} body={reel.hero.body} cta={reel.hero.cta} /> : null}
          <StoryReel
            pieces={pieces}
            label={reel.hero ? plainLine(lineWords(reel.hero.headline)) : pieces[0].name}
            // On a phone the reel comes first so the whole card sits above the dock; the words still come first when read aloud.
            className={reel.hero ? "order-first md:order-none" : "md:col-span-2 md:mx-auto md:w-full md:max-w-md"}
          />
        </div>
      ) : hero ? (
        <AuroraOpening section={hero} season={season} side={side} piece={piece} first={first} />
      ) : (
        <SectionList {...list} to={size} />
      )}
      <SectionList {...list} from={size} />
    </>
  );
}
