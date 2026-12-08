import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { featuredCards, SectionList } from "@/components/sections/section-list";
import { JsonLd } from "@/components/shared/json-ld";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { FEATURED_BUTTON } from "@/features/home/featured-product";
import { stockLabel, stockToShow } from "@/features/products/stock-label";
import { loadHome } from "@/lib/api/pages-load";
import { loadProducts } from "@/lib/api/products-load";
import type { SectionOf } from "@/lib/api/sections";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { lineWords, plainLine } from "@/lib/markdown";
import { legacyHomeSections } from "@/lib/sections/legacy";
import { shownFeatured } from "@/lib/sections/needs";
import { homeJsonLd } from "@/lib/seo/json-ld";
import { cn } from "@/lib/utils";
import { openingOf, railAfterOpening, type Reel } from "@/v2/home/opening";
import { PromiseRow } from "@/v2/home/promise-row";
import { type StoryPiece, StoryReel } from "@/v2/home/story-reel";
import { LABEL } from "@/v2/look";

// Set per page: a canonical in the layout would be inherited by every route.
export const metadata: Metadata = { alternates: { canonical: "/" } };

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

/** The hero's words beside the reel on a computer and above it on a phone: the page's title. */
function OpeningWords({ hero }: { hero: SectionOf<"hero"> }) {
  return (
    <div className="flex flex-col items-start gap-4 md:gap-5">
      {hero.eyebrow ? (
        <p className={cn(LABEL, "text-muted-foreground")}>
          <MarkdownLine text={hero.eyebrow} />
        </p>
      ) : null}
      <h1 className="font-display text-[clamp(2.25rem,5vw,4.5rem)] leading-[0.98] text-balance text-foreground">
        <MarkdownLine text={hero.headline} />
      </h1>
      {hero.body ? <Markdown text={hero.body} className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground" /> : null}
      {hero.cta ? (
        <Link
          href={hero.cta.href}
          className="mt-1 inline-flex min-h-12 items-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-background transition-transform duration-120 ease-snap active:scale-[0.97]"
        >
          {hero.cta.label}
          <ArrowRight aria-hidden strokeWidth={1.75} className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}

/**
 * The new store's home page (Phase 19d): the opening (the story reel, or a hero or photo on its own), the promise row,
 * the trending rail right after them, then the rest in Mission Control's order.
 */
export default async function HomePage() {
  const [result, published] = await Promise.all([loadSite(), loadHome()]);
  if (result.state !== "ready") return null; // the shell shows the right message
  const { site } = result;
  // No sections published: the home page is the old home, built from the old home fields.
  let sections = published;
  if (sections.length === 0) {
    const [first] = await loadProducts();
    sections = legacyHomeSections(site.home, first?.image ? first.slug : undefined, site.brand.name);
  }
  const { reel, size } = openingOf(sections);
  const ordered = railAfterOpening(sections, size);
  const pieces = reel ? await storyPieces(reel) : [];
  const list = { sections: ordered, page: "home", notify: site.notify };

  return (
    <>
      <JsonLd data={homeJsonLd(site, env.NEXT_PUBLIC_SITE_URL)} />
      {reel && pieces.length > 0 ? (
        <div className="container-page grid gap-6 pt-3 md:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] md:items-center md:gap-14 md:pt-8">
          {reel.hero ? <OpeningWords hero={reel.hero} /> : null}
          <StoryReel
            pieces={pieces}
            label={reel.hero ? plainLine(lineWords(reel.hero.headline)) : pieces[0].name}
            // On a phone the reel comes first so the whole card sits above the dock; the words still come first when read aloud.
            className={reel.hero ? "order-first md:order-none" : "md:col-span-2 md:mx-auto md:w-full md:max-w-md"}
          />
        </div>
      ) : (
        <SectionList {...list} to={size} />
      )}
      <PromiseRow words={site.frame} />
      <SectionList {...list} from={size} />
    </>
  );
}
