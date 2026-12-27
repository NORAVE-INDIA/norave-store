import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { Corrected, foundNothing } from "@/features/search/corrected";
import type { SearchPageData } from "@/features/search/load-search";
import { StoryRows } from "@/features/search/story-rows";
import type { SearchPart } from "@/lib/api/collections";
import type { Trending } from "@/lib/api/trending";
import { cn } from "@/lib/utils";

import { ProductCard, ProductCardSkeleton } from "../kit/product-card";
import { LABEL } from "../look";
import { RecentlyViewed } from "../product/recently-viewed";
import { ForYou } from "./for-you";
import { SEARCH_GRID, SEARCH_ROW } from "./layout";
import { Chips, nothingLine } from "./results";
import { SearchControls } from "./search-controls";
import { SearchReading } from "./reading";
import { partsOf, pieceOf, UnderstoodChips } from "./understood";

const PAGE = "container-page flex flex-1 flex-col pt-6 pb-28 md:pt-10 lg:pb-24";
// Three lines at most, should one long word be searched; the field below holds every word.
const TITLE = "font-luxe font-light text-[clamp(2.25rem,6vw,4.5rem)] leading-[0.98] text-balance text-foreground line-clamp-3 break-words";
const NOTE = "text-muted-foreground";
/** The trending pieces shown before any words or when they find nothing: two rows on a computer, four on a phone. */
const PICKS = 8;
const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

/**
 * The search page in the new store (Phase 19e3): the words in a round field, Offers beside it, the matching
 * collections as chips and the pieces on the new cards. The search sheet's "See all" lands here, and the dock's Search
 * opens it empty, where the shopper's recent searches and Mission Control's trending pieces fill it (owner, 10 Dec 2026).
 */
export function V2SearchPage({ data, shown, trending }: { data: SearchPageData; shown: number; trending: Trending | null }) {
  const { q, offers, drop, result, failed } = data;
  return (
    <section className={PAGE}>
      <h1 className={TITLE}>{titleOf(q, result)}</h1>
      <SearchControls key={q} q={q} offers={offers} sending={<FoundSkeleton reading />}>
        {failed ? (
          <p role="status" className={cn(NOTE, "mt-12")}>
            Search could not load. Please try again in a moment.
          </p>
        ) : null}
        {result ? <Found result={result} q={q} offers={offers} drop={drop} shown={shown} /> : null}
        {!q ? (
          <>
            <ForYou />
            <RecentlyViewed id="search-viewed" className="mt-12 md:mt-16" />
          </>
        ) : null}
        {/* Before any words, and under a search that found nothing, so the page is never a dead end. */}
        <Picks trending={trending} />
      </SearchControls>
    </section>
  );
}

/** Mission Control's trending pieces under its own words, so a search with no words, or none that match, still has something to open. */
function Picks({ trending }: { trending: Trending | null }) {
  if (!trending?.enabled || trending.items.length === 0) return null;
  const items = trending.items.slice(0, PICKS);
  return (
    <section aria-labelledby="search-trending" className="mt-12 flex flex-col gap-6 md:mt-16">
      <div className="flex flex-col gap-2">
        {trending.eyebrow ? <p className={cn(LABEL, "text-muted-foreground")}>{trending.eyebrow}</p> : null}
        <h2 id="search-trending" className="font-luxe text-3xl leading-tight font-light text-balance text-foreground md:text-4xl">
          {trending.heading}
        </h2>
      </div>
      <ul className={SEARCH_GRID}>
        {items.map((card) => (
          <ProductCard key={card.slug} card={card} />
        ))}
      </ul>
    </section>
  );
}

/**
 * The headline: a short search repeats the words; a long sentence is never echoed back (it reads like a form), so the
 * page names the piece it understood, like a collection page, and the chips and the field hold the rest.
 */
function titleOf(q: string, result: SearchPageData["result"]): string {
  if (!q) return "Search";
  if (result?.understood) return pieceOf(result.understood) ?? "Search";
  return `Results for “${result?.corrected || q}”`;
}

/** The same search without one more part: the address a chip's close opens. */
function without(q: string, offers: boolean, drop: SearchPart[], part: SearchPart): string {
  const params = new URLSearchParams({ q });
  if (offers) params.set("offers", "1");
  for (const p of [...drop, part]) params.append("drop", p);
  return `/search?${params}`;
}

type FoundProps = { result: NonNullable<SearchPageData["result"]>; q: string; offers: boolean; drop: SearchPart[]; shown: number };

function Found({ result, q, offers, drop, shown }: FoundProps) {
  const understood = result.understood;
  const chips = understood ? <UnderstoodChips understood={understood} dropHref={(part) => without(q, offers, drop, part)} /> : null;
  if (understood && result.products.length === 0) {
    return (
      <div className="mt-10 flex flex-col gap-6">
        {chips}
        {result.stories.length === 0 ? <p className="font-luxe text-3xl leading-tight text-balance text-foreground">{nothingLine(q, partsOf(understood).length)}</p> : null}
        <StoryRows stories={result.stories} className="max-w-xl" />
      </div>
    );
  }
  if (foundNothing(result)) {
    return (
      <div className="mt-14 flex flex-col gap-3">
        <p className="font-luxe text-3xl leading-tight text-balance text-foreground">
          {offers ? "Nothing on offer matches these words." : "Nothing matches these words."}
        </p>
        <p className={NOTE}>{offers ? "Turn Offers off to see every piece that matches." : "Try another word for it, or fewer words."}</p>
      </div>
    );
  }
  return (
    <div className="mt-10 flex flex-col gap-8">
      <Corrected result={result} />
      {/* The heading the result cards sit under, so the page reads h1, h2, then each card. */}
      {chips}
      {result.total > 0 || result.stories.length === 0 ? <h2 className={cn(LABEL, "text-muted-foreground")}>{pieces(result.total)}</h2> : null}
      {understood ? null : <Chips collections={result.collections} />}
      {result.products.length > 0 ? (
        <ul className={SEARCH_GRID}>
          {result.products.map((card, i) => (
            <ProductCard key={card.slug} card={card} priority={i < 2} />
          ))}
        </ul>
      ) : null}
      {result.total > shown ? <p className={cn(NOTE, "text-sm")}>These are the first {shown}. Add a word to narrow the search.</p> : null}
      <StoryRows stories={result.stories} className="max-w-xl" />
    </div>
  );
}

/** Loading placeholder with the shape of the search page: the title, the round field and Offers, then the cards. */
export function V2SearchSkeleton() {
  return (
    <div aria-busy aria-label="Loading search" className={PAGE}>
      <Skeleton className={cn("h-14 rounded-full", skeletonWidth(1))} />
      <div className={SEARCH_ROW}>
        <Skeleton className="h-13 w-full max-w-xl rounded-full" />
        <Skeleton className="h-11 w-28 rounded-full" />
      </div>
      <FoundSkeleton />
    </div>
  );
}

/**
 * The results' shape while a search that was sent loads: what it understood (a row of chips), the count, then the
 * cards. The page's field shows it in place of suggestions, so the shopper never reads "Nothing matches" first;
 * reading adds the line that says what the search is doing (a search was sent, so there are words to read).
 */
export function FoundSkeleton({ reading = false }: { reading?: boolean }) {
  return (
    <div aria-busy aria-label="Searching" className="mt-10 flex flex-col gap-8">
      {reading ? <SearchReading /> : null}
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-3 w-24 rounded-full" />
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className={cn("h-11 rounded-full", ["w-24", "w-20", "w-28"][i])} />
          ))}
        </div>
      </div>
      <Skeleton className="h-3 w-20 rounded-full" />
      <ul className={SEARCH_GRID}>
        {Array.from({ length: 8 }, (_, i) => (
          <ProductCardSkeleton key={i} index={i} />
        ))}
      </ul>
    </div>
  );
}
