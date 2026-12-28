import { ArrowRight, Clock, X } from "lucide-react";
import Link from "next/link";

import { ProductImage } from "@/components/shared/product-image";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { stockToShow } from "@/features/products/stock-label";
import { Corrected } from "@/features/search/corrected";
import type { SearchState } from "@/features/search/search-results";
import { StoryRows } from "@/features/search/story-rows";
import type { CollectionLink, SearchPart } from "@/lib/api/collections";
import type { ProductCard as Card } from "@/lib/api/products";
import { otherSide, SIDE_NAME, type Side, withSide } from "@/lib/side/side";
import { formatPrice, piecePrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { LABEL, PILL } from "../look";
import { CHIP } from "./layout";
import { SearchReading } from "./reading";
import { partsOf, UnderstoodChips } from "./understood";
import { ButtonIcon } from "@/components/shared/button-icon";

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;
const LIST = "list-none divide-y divide-border overflow-hidden rounded-card bg-card";
const NOTE = "px-1 text-muted-foreground";
// A click that opens a new tab (Cmd, Ctrl, Shift or Alt held) leaves the sheet open, so its Back step stays in use.
const ifPlain = (onOpen: () => void) => (e: React.MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  onOpen();
};

/** The matching collections as round chips. In the sheet, opening one closes it and takes the sheet's place in history. */
export function Chips({ collections, side = null, onOpen }: { collections: CollectionLink[]; side?: Side | null; onOpen?: () => void }) {
  if (collections.length === 0) return null;
  return (
    <ul aria-label="Collections" className="flex list-none flex-wrap gap-2">
      {collections.map((c) => (
        <li key={c.slug}>
          <Link
            href={withSide(`/collections/${c.slug}`, side)}
            replace={Boolean(onOpen)}
            onClick={onOpen ? ifPlain(onOpen) : undefined}
            className={CHIP}
          >
            <ButtonIcon label={c.name} />
            {c.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One piece: its photo, name and price, the MRP struck through when it is on sale. */
function Row({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const mrp = card.mrp_paise !== null && card.mrp_paise > card.price_paise ? card.mrp_paise : null;
  return (
    <li>
      <Link href={`/products/${card.slug}`} replace onClick={ifPlain(onOpen)} className="group flex items-center gap-3.5 p-2.5 pr-4 outline-none transition-colors duration-200 hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.05]">
        <span className="relative block aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-inner bg-surface">
          {card.image ? <ProductImage image={{ ...card.image, alt: "" }} sizes="56px" className="size-full object-cover" /> : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-luxe text-lg leading-snug text-foreground">{card.name}</span>
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
            <span className="text-foreground">{piecePrice(card.price_paise)}</span>
            {mrp ? (
              <s className="text-muted-foreground">
                {/* Struck text is not read out as struck, so a screen reader hears which price was before. */}
                <span className="sr-only">MRP </span>
                {formatPrice(mrp)}
              </s>
            ) : null}
            {stockToShow(card.sell_state, card.stock) === "sold_out" ? <span className="text-muted-foreground">Sold out</span> : null}
          </span>
        </span>
        <ArrowRight aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-snap group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

type ResultsProps = {
  search: SearchState;
  query: string;
  onOpen: () => void;
  onSeeAll: () => void;
  onDrop?: (part: SearchPart) => void;
  /** The mic is still hearing: the words are not finished, so nothing is "not found" yet. */
  listening?: boolean;
  /** A finished voice search is being read: the skeleton says what the search is doing. */
  reading?: boolean;
};

/**
 * What the new store's search shows for the words typed: collections, pieces, and a way to every result. A long
 * search shows what it understood instead of the collections, each part with a close (onDrop).
 */
export function Results({ search, query, onOpen, onSeeAll, onDrop, listening = false, reading = false }: ResultsProps) {
  if (search.status === "error") {
    return (
      <p role="status" className={NOTE}>
        Search could not load. Please try again.
      </p>
    );
  }
  const { result } = search;
  // "Nothing matches" only for an answer to the words on screen, once the shopper stopped speaking; until then the
  // rows' shape, never an empty line that the next answer contradicts a moment later.
  const settled = search.status === "done" && !listening;
  // A finished voice search being read never shows what half the sentence found: it says what it is doing instead.
  if (reading && !listening && search.status === "loading") {
    return (
      <div className="flex flex-col gap-3">
        <div className="px-1">
          <SearchReading />
        </div>
        <ResultsSkeleton />
      </div>
    );
  }
  // With nothing on this side of the store, the other side's pieces show under its name.
  const across = result?.for && result.products.length === 0 && result.other_products.length > 0 ? otherSide(result.for) : null;
  const products = across && result ? result.other_products : (result?.products ?? []);
  const total = across && result ? result.other_side : (result?.total ?? 0);
  if (!result || (!settled && products.length === 0 && result.stories.length === 0)) return <ResultsSkeleton />;
  const understood = result.understood;
  if (products.length === 0 && result.stories.length === 0 && (understood || result.collections.length === 0)) {
    return (
      <div className="flex flex-col gap-4">
        {understood ? <UnderstoodChips understood={understood} onDrop={onDrop} /> : null}
        <p role="status" className={NOTE}>
          {nothingLine(query, understood ? partsOf(understood).length : null)}
        </p>
      </div>
    );
  }
  return (
    <div aria-busy={search.status === "loading"} className={cn("flex flex-col gap-4 transition-opacity duration-200", search.status === "loading" && "opacity-60")}>
      <Corrected result={result} className="px-1" />
      {understood ? <UnderstoodChips understood={understood} onDrop={onDrop} /> : <Chips collections={result.collections} side={result.for} onOpen={onOpen} />}
      {across ? <h3 className={cn(LABEL, "px-1 text-muted-foreground")}>In {SIDE_NAME[across]}</h3> : null}
      {products.length > 0 ? (
        <ul aria-label="Pieces" className={LIST}>
          {products.map((card) => (
            <Row key={card.slug} card={card} onOpen={onOpen} />
          ))}
        </ul>
      ) : null}
      {total > products.length ? (
        <button
          type="button"
          onClick={onSeeAll}
          className={cn(PILL, "self-start")}
        >
          See all {pieces(total)}
          <ArrowRight aria-hidden strokeWidth={1.5} className="size-4" />
        </button>
      ) : null}
      <StoryRows stories={result.stories} onOpen={ifPlain(onOpen)} replace />
    </div>
  );
}

/** What to say when nothing is found: parts is how many parts a long search was read into, null for a short one. */
export function nothingLine(query: string, parts: number | null): string {
  if (parts === null) return `Nothing matches “${query}”. Try another word for it.`;
  if (parts === 0) return "Tell us the piece you are after, like boots or a hat, with a colour or a size if you like.";
  return "Nothing matches all of that. Close a part above, or say it another way.";
}

/** The rows' shape while the first answer loads. */
export function ResultsSkeleton() {
  return (
    <ul aria-busy aria-label="Searching" className={LIST}>
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex items-center gap-3.5 p-2.5">
          <Skeleton className="aspect-[4/5] w-14 shrink-0 rounded-inner" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cn("h-4 rounded-full", skeletonWidth(i))} />
            <Skeleton className={cn("h-3 rounded-full", skeletonWidth(i + 3))} />
          </div>
        </li>
      ))}
    </ul>
  );
}

type RecentProps = { items: string[]; onPick: (term: string) => void; onForget: (term: string) => void };

/** The last searches on this device, to run again or remove. */
export function Recent({ items, onPick, onForget }: RecentProps) {
  if (items.length === 0) return <p className={NOTE}>Search for a piece or a collection by name.</p>;
  return (
    <section aria-labelledby="v2-recent" className="flex flex-col gap-2.5">
      <h3 id="v2-recent" className={cn(LABEL, "px-1 text-muted-foreground")}>
        Recent searches
      </h3>
      <ul className={LIST}>
        {items.map((term) => (
          <li key={term} className="flex items-center">
            <button
              type="button"
              onClick={() => onPick(term)}
              className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-4 text-left text-base text-foreground outline-none transition-colors duration-200 hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.05]"
            >
              <Clock aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{term}</span>
            </button>
            <button
              type="button"
              aria-label={`Remove ${term} from recent searches`}
              onClick={() => onForget(term)}
              // Focus fills the round button inside the row, so the list's rounded corner never cuts a ring.
              className="mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-200 hover:text-foreground focus-visible:bg-foreground/[0.14] focus-visible:text-foreground"
            >
              <X aria-hidden className="size-4" strokeWidth={1.5} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
