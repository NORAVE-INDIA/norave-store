"use client";

import { Clock } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { readRecent, rememberSearch } from "@/features/search/recent-searches";
import { useSearch } from "@/features/search/use-search";
import { withSide } from "@/lib/side/side";
import { useAskSide } from "@/lib/side/side-store";
import { cn } from "@/lib/utils";

import { ProductCard, ProductCardSkeleton } from "../kit/product-card";
import { LABEL } from "../look";
import { CHIP, SEARCH_GRID } from "./layout";

/** Pieces shown from the last search: one row on a computer, two on a phone. */
const LAST = 4;
const HEAD = cn(LABEL, "text-muted-foreground");
// The list is read once when the page opens; it changes only when a search runs, which opens a new page.
const still = () => () => {};
// Joined into one string, so the same list reads as the same snapshot.
const recentNow = () => readRecent().join("\n");

/**
 * The search page before any words (owner, 10 Dec 2026): this shopper's recent searches to run again, and pieces from
 * the last one. Both are read on this device only, so the server sends nothing for them and nothing shows until the
 * page is open; a first visit shows neither.
 */
export function ForYou() {
  const joined = useSyncExternalStore(still, recentNow, () => "");
  const recent = joined ? joined.split("\n") : [];
  const last = recent[0] ?? "";
  const search = useSearch(last);
  const side = useAskSide();
  if (recent.length === 0) return null;
  const pieces = search.result?.products.slice(0, LAST) ?? [];
  // A failed or empty answer simply leaves the row out; the recent searches still help.
  const showPieces = search.status === "loading" || pieces.length > 0;
  return (
    <div className="mt-10 flex flex-col gap-12 md:mt-12">
      <section aria-labelledby="search-recent" className="flex flex-col gap-4">
        <h2 id="search-recent" className={HEAD}>
          Recent searches
        </h2>
        <ul className="flex list-none flex-wrap gap-2">
          {recent.map((term) => (
            <li key={term}>
              <Link href={withSide(`/search?q=${encodeURIComponent(term)}`, side)} onClick={() => rememberSearch(term)} className={CHIP}>
                <Clock aria-hidden strokeWidth={1.5} className="size-4 text-muted-foreground" />
                {term}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {showPieces ? (
        <section aria-labelledby="search-last" aria-busy={search.status === "loading"} className="flex flex-col gap-6">
          <h2 id="search-last" className={HEAD}>
            From your search for “{last}”
          </h2>
          <ul className={SEARCH_GRID}>
            {pieces.length > 0
              ? pieces.map((card) => <ProductCard key={card.slug} card={card} />)
              : Array.from({ length: LAST }, (_, i) => <ProductCardSkeleton key={i} index={i} />)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
