import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { SearchPageData } from "@/features/search/load-search";
import { cn } from "@/lib/utils";

import { ProductCard, ProductCardSkeleton } from "../kit/product-card";
import { LABEL } from "../look";
import { SEARCH_ROW } from "./layout";
import { Chips } from "./results";
import { SearchControls } from "./search-controls";

const PAGE = "container-page flex flex-1 flex-col pt-6 pb-28 md:pt-10 lg:pb-24";
const TITLE = "font-luxe font-light text-[clamp(2.25rem,6vw,4.5rem)] leading-[0.98] text-balance text-foreground";
const GRID = "grid list-none grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-5 md:gap-y-12 lg:grid-cols-4";
const NOTE = "text-muted-foreground";
const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

/**
 * The search page in the new store (Phase 19e3): the words in a round field, Offers beside it, the matching
 * collections as chips and the pieces on the new cards. The search sheet's "See all" lands here.
 */
export function V2SearchPage({ data, shown }: { data: SearchPageData; shown: number }) {
  const { q, offers, result, failed } = data;
  return (
    <section className={PAGE}>
      <h1 className={TITLE}>{q ? `Results for “${q}”` : "Search"}</h1>
      <SearchControls q={q} offers={offers}>
        {failed ? (
          <p role="status" className={cn(NOTE, "mt-12")}>
            Search could not load. Please try again in a moment.
          </p>
        ) : null}
        {result ? <Found result={result} offers={offers} shown={shown} /> : null}
      </SearchControls>
    </section>
  );
}

function Found({ result, offers, shown }: { result: NonNullable<SearchPageData["result"]>; offers: boolean; shown: number }) {
  if (result.products.length === 0 && result.collections.length === 0) {
    return (
      <div className="mt-14 flex flex-col gap-3">
        <p className="font-luxe text-3xl leading-tight text-balance text-foreground">
          {offers ? "Nothing on offer matches these words." : "Nothing matches these words."}
        </p>
        <p className={NOTE}>{offers ? "Turn Offers off to see every piece that matches." : "Try a shorter word, or the name of a collection."}</p>
      </div>
    );
  }
  return (
    <div className="mt-10 flex flex-col gap-8">
      {/* The heading the result cards sit under, so the page reads h1, h2, then each card. */}
      <h2 className={cn(LABEL, "text-muted-foreground")}>{pieces(result.total)}</h2>
      <Chips collections={result.collections} />
      {result.products.length > 0 ? (
        <ul className={GRID}>
          {result.products.map((card, i) => (
            <ProductCard key={card.slug} card={card} priority={i < 2} />
          ))}
        </ul>
      ) : null}
      {result.total > shown ? <p className={cn(NOTE, "text-sm")}>These are the first {shown}. Add a word to narrow the search.</p> : null}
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
      <Skeleton className="mt-10 h-3 w-20 rounded-full" />
      <ul className={cn(GRID, "mt-8")}>
        {Array.from({ length: 8 }, (_, i) => (
          <ProductCardSkeleton key={i} index={i} />
        ))}
      </ul>
    </div>
  );
}
