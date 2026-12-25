import { History, X } from "lucide-react";
import Link from "next/link";
import { memo } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { ProductCard } from "@/features/products/product-card";
import { GRID } from "@/features/products/product-grid";
import { stockToShow } from "@/features/products/stock-label";
import type { CollectionLink, SearchResult } from "@/lib/api/collections";
import type { ProductCard as Card } from "@/lib/api/products";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

import { StoryRows } from "./story-rows";

const LABEL = "tracking-label text-[0.7rem] uppercase text-muted-foreground";
const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

export type SearchState = { status: "idle" | "loading" | "done" | "error"; result: SearchResult | null };

/** The matching collections, as quiet outlined links. */
function CollectionLinks({ collections, onOpen }: { collections: CollectionLink[]; onOpen?: () => void }) {
  if (collections.length === 0) return null;
  return (
    <ul aria-label="Collections" className="flex list-none flex-wrap gap-2">
      {collections.map((c) => (
        <li key={c.slug}>
          <Link
            href={`/collections/${c.slug}`}
            onClick={onOpen}
            className="inline-flex min-h-11 items-center border border-border-strong px-4 text-sm text-foreground transition-colors duration-(--duration-base) hover:border-foreground"
          >
            {c.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const ResultRow = memo(function ResultRow({ card, onOpen }: { card: Card; onOpen: () => void }) {
  return (
    <li className="border-b border-border">
      <Link href={`/products/${card.slug}`} onClick={onOpen} className="group flex items-center gap-4 py-3 outline-offset-2">
        <span className="relative block aspect-[4/5] w-14 shrink-0 overflow-hidden bg-surface">
          {card.image ? <ProductImage image={{ ...card.image, alt: "" }} sizes="56px" className="size-full object-cover" /> : null}
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate font-luxe text-lg leading-snug text-ink transition-colors group-hover:text-muted-foreground">{card.name}</span>
          <span className="text-sm text-muted-foreground">
            {formatPrice(card.price_paise)}
            {stockToShow(card.sell_state, card.stock) === "sold_out" ? ", sold out" : ""}
          </span>
        </span>
      </Link>
    </li>
  );
});

type PanelProps = { search: SearchState; query: string; onOpen: () => void; onSeeAll: () => void };

/** What the search panel shows for the words typed: matching collections and pieces, and a way to every result. */
export function PanelResults({ search, query, onOpen, onSeeAll }: PanelProps) {
  if (search.status === "error") {
    return (
      <p role="status" className="text-muted-foreground">
        Search could not load. Please try again.
      </p>
    );
  }
  const { result } = search;
  if (!result) return <PanelSkeleton />;
  if (result.products.length === 0 && result.collections.length === 0 && result.stories.length === 0) {
    return (
      <p role="status" className="text-muted-foreground">
        Nothing matches “{query}”. Try a shorter word.
      </p>
    );
  }
  return (
    <div aria-busy={search.status === "loading"} className={cn("flex flex-col gap-6 transition-opacity duration-(--duration-fast)", search.status === "loading" && "opacity-60")}>
      <CollectionLinks collections={result.collections} onOpen={onOpen} />
      {result.products.length > 0 ? (
        <ul aria-label="Pieces" className="grid list-none gap-x-10 md:grid-cols-2">
          {result.products.map((card) => (
            <ResultRow key={card.slug} card={card} onOpen={onOpen} />
          ))}
        </ul>
      ) : null}
      {result.total > result.products.length ? (
        <button type="button" onClick={onSeeAll} className="tracking-label inline-flex min-h-11 items-center gap-1.5 self-start text-[0.7rem] uppercase text-foreground underline underline-offset-4">
          <ButtonIcon label="See all" />
          See all {pieces(result.total)}
        </button>
      ) : null}
      <StoryRows stories={result.stories} onOpen={onOpen} />
    </div>
  );
}

function PanelSkeleton() {
  return (
    <ul aria-busy aria-label="Searching" className="grid list-none gap-x-10 md:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex items-center gap-4 border-b border-border py-3">
          <Skeleton className="aspect-[4/5] w-14 shrink-0" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cn("h-4", skeletonWidth(i))} />
            <Skeleton className={cn("h-3", skeletonWidth(i + 3))} />
          </div>
        </li>
      ))}
    </ul>
  );
}

type RecentProps = { items: string[]; onPick: (term: string) => void; onForget: (term: string) => void };

/** The last searches on this device, to run again or remove. */
export function RecentList({ items, onPick, onForget }: RecentProps) {
  if (items.length === 0) return <p className="text-muted-foreground">Search for a piece or a collection by name.</p>;
  return (
    <section aria-labelledby="recent-heading">
      <h3 id="recent-heading" className={cn(LABEL, "mb-2")}>
        Recent searches
      </h3>
      <ul className="flex list-none flex-col">
        {items.map((term) => (
          <li key={term} className="flex items-center justify-between gap-2 border-b border-border">
            <button type="button" onClick={() => onPick(term)} className="flex min-h-12 flex-1 items-center gap-3 text-left text-base text-foreground transition-colors hover:text-muted-foreground">
              <History aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-muted-foreground" />
              {term}
            </button>
            <button
              type="button"
              aria-label={`Remove ${term} from recent searches`}
              onClick={() => onForget(term)}
              className="inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
            >
              <X aria-hidden className="size-4" strokeWidth={1.5} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The search page's results: how many, the matching collections, then the pieces as cards. */
export function SearchPageResults({ result, shown }: { result: SearchResult; shown: number }) {
  if (result.products.length === 0 && result.collections.length === 0 && result.stories.length === 0) {
    return (
      <div className="mt-14 flex flex-col gap-3">
        <p className="font-luxe text-3xl text-ink">Nothing matches these words.</p>
        <p className="text-muted-foreground">Try a shorter word, or the name of a collection.</p>
      </div>
    );
  }
  return (
    <div className="mt-12 flex flex-col gap-10">
      {/* The heading the result cards (h3) sit under, so the page reads h1, h2, h3 (14e). */}
      {result.total > 0 || result.stories.length === 0 ? <h2 className={LABEL}>{pieces(result.total)}</h2> : null}
      <CollectionLinks collections={result.collections} />
      {result.products.length > 0 ? (
        <ul className={cn(GRID, "list-none")}>
          {result.products.map((card, i) => (
            <ProductCard key={card.slug} card={card} priority={i < 2} />
          ))}
        </ul>
      ) : null}
      {result.total > shown ? <p className="text-sm text-muted-foreground">These are the first {shown}. Add a word to narrow the search.</p> : null}
      <StoryRows stories={result.stories} className="max-w-xl" />
    </div>
  );
}
