"use client";

import { ArrowUpLeft, Clock, LayoutGrid, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { forgetSearch, readRecent, rememberSearch } from "@/features/search/recent-searches";
import { useSearch } from "@/features/search/use-search";
import { cleanSearch, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { withSide } from "@/lib/side/side";
import { useAskSide } from "@/lib/side/side-store";
import { cn } from "@/lib/utils";

import { ResultsSkeleton } from "./results";

const LIST = "list-none divide-y divide-border overflow-hidden rounded-card bg-card transition-opacity duration-200";
const ROW = "flex min-h-13 min-w-0 flex-1 items-center gap-3 py-2 pl-3 text-left text-base outline-none transition-colors duration-200 hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.05]";
const SIDE = "mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-200 hover:text-foreground focus-visible:bg-foreground/[0.14] focus-visible:text-foreground";
/** Matching recent searches shown above the store's suggestions. */
const RECENT_MAX = 3;

/** The words typed stay quiet and the rest of the suggestion is bold, so the shopper sees how it would complete. */
export function Completed({ text, typed }: { text: string; typed: string }) {
  const at = typed ? text.toLowerCase().indexOf(typed.toLowerCase()) : -1;
  if (at < 0) return <span className="truncate font-semibold text-foreground">{text}</span>;
  const end = at + typed.length;
  return (
    <span className="truncate text-muted-foreground">
      <b className="font-semibold text-foreground">{text.slice(0, at)}</b>
      {text.slice(at, end)}
      <b className="font-semibold text-foreground">{text.slice(end)}</b>
    </span>
  );
}

type RowProps = { icon: ReactNode; text: string; typed: string; href?: string; onGo: () => void; side: ReactNode };

/** One suggestion: the whole row goes there, and the round button at its end does the row's second job. */
function Row({ icon, text, typed, href, onGo, side }: RowProps) {
  const body = (
    <>
      <span aria-hidden className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-inner bg-surface text-muted-foreground">
        {icon}
      </span>
      <Completed text={text} typed={typed} />
    </>
  );
  return (
    <li className="flex items-center">
      {href ? (
        <Link href={href} onClick={onGo} className={ROW}>
          {body}
        </Link>
      ) : (
        <button type="button" onClick={onGo} className={ROW}>
          {body}
        </button>
      )}
      {side}
    </li>
  );
}

type SuggestProps = {
  /** What is in the field now. */
  text: string;
  /** Runs a search for these words. */
  onSearch: (words: string) => void;
  /** Puts these words in the field to keep typing, without searching. */
  onFill: (words: string) => void;
  /** The mic is still hearing: the words are not finished, so nothing is "not found" yet. */
  listening?: boolean;
};

/**
 * Suggestions as the shopper types (owner, 10 Dec 2026, from a shopping app's search): from the first letter, this
 * device's matching recent searches (each can be removed), then the store's collections, pieces and stories for the words.
 * A row goes there; the ↖ at its end puts its words in the field to keep typing. Updated with every key.
 */
export function Suggest({ text, onSearch, onFill, listening = false }: SuggestProps) {
  const typed = cleanSearch(text);
  const [recent, setRecent] = useState(readRecent);
  const search = useSearch(text);
  const side = useAskSide();
  const mine = recent.filter((t) => t.toLowerCase().includes(typed.toLowerCase())).slice(0, RECENT_MAX);
  const collections = search.result?.collections ?? [];
  // With nothing on this side, the other side's pieces, each marked by its own colours when opened.
  const products = (search.result?.products.length ? search.result.products : search.result?.other_products) ?? [];
  const stories = search.result?.stories ?? [];
  const shown = mine.length + collections.length + products.length + stories.length;
  // Opening a suggestion keeps the words typed for next time, as a search would.
  const kept = () => {
    if (searchLength(typed) >= SEARCH_MIN) rememberSearch(typed);
  };
  const fill = (words: string) => (
    <button type="button" aria-label={`Put ${words} in the search`} onClick={() => onFill(words)} className={SIDE}>
      <ArrowUpLeft aria-hidden strokeWidth={1.5} className="size-4" />
    </button>
  );
  return (
    <div aria-busy={search.status === "loading"} className="mt-6 flex flex-col gap-3">
      {/* Said once the list settles, so a screen reader knows suggestions came. */}
      <p role="status" className="sr-only">
        {search.status === "loading" || shown === 0 ? "" : `${shown} ${shown === 1 ? "suggestion" : "suggestions"}`}
      </p>
      {shown > 0 ? (
        // The last answer stays, dimmed, until the next one comes, so the list never jumps while typing.
        <ul aria-label="Suggestions" className={cn(LIST, search.status === "loading" && "opacity-70")}>
          {mine.map((t) => (
            <Row
              key={`r-${t}`}
              icon={<Clock strokeWidth={1.5} className="size-4" />}
              text={t}
              typed={typed}
              onGo={() => onSearch(t)}
              side={
                <button type="button" aria-label={`Remove ${t} from recent searches`} onClick={() => setRecent(forgetSearch(t))} className={SIDE}>
                  <X aria-hidden strokeWidth={1.5} className="size-4" />
                </button>
              }
            />
          ))}
          {collections.map((c) => (
            <Row key={`c-${c.slug}`} icon={<LayoutGrid strokeWidth={1.5} className="size-4" />} text={c.name} typed={typed} href={withSide(`/collections/${c.slug}`, side)} onGo={kept} side={fill(c.name)} />
          ))}
          {products.map((p) => (
            <Row
              key={`p-${p.slug}`}
              icon={p.image ? <ProductImage image={{ ...p.image, alt: "" }} sizes="40px" className="size-full object-cover" /> : null}
              text={p.name}
              typed={typed}
              href={`/products/${p.slug}`}
              onGo={kept}
              side={fill(p.name)}
            />
          ))}
          {stories.map((s) => (
            <Row
              key={`s-${s.slug}`}
              icon={<Image src={s.image} alt="" width={40} height={40} unoptimized className="size-full object-cover" style={{ objectPosition: s.focus }} />}
              text={s.title}
              typed={typed}
              href={`/pages/${s.slug}`}
              onGo={kept}
              side={fill(s.title)}
            />
          ))}
        </ul>
      ) : search.status === "loading" || (listening && search.status !== "error") ? (
        <ResultsSkeleton />
      ) : null}
      {search.status === "error" ? (
        <p role="status" className="px-1 text-muted-foreground">
          Suggestions could not load. Tap the magnifier to search.
        </p>
      ) : null}
      {search.status === "done" && shown === 0 && !listening ? (
        <p role="status" className="px-1 text-muted-foreground">
          Nothing matches “{typed}”. Try another word for it.
        </p>
      ) : null}
    </div>
  );
}
