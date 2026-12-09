"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useOptimistic, useTransition } from "react";

import { OffersChip } from "@/features/collections/offers-chip";
import { track } from "@/lib/analytics/track";
import { cleanSearch, SEARCH_MAX } from "@/lib/api/collection-query";
import { cn } from "@/lib/utils";

import { PILL } from "../look";
import { SEARCH_FIELD, SEARCH_ROW } from "./layout";

const address = (q: string, offers: boolean) => {
  const params = new URLSearchParams({ q });
  if (offers) params.set("offers", "1");
  return `/search?${params}`;
};

/**
 * The search page's field and Offers, over its results (Phase 19e3). New words or Offers fade the old results until
 * the new ones arrive, so a slow connection never looks like nothing happened. Without scripts it is a plain form.
 */
export function SearchControls({ q, offers, children }: { q: string; offers: boolean; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shownOffers, setShownOffers] = useOptimistic(offers);
  const search = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const words = cleanSearch(String(new FormData(e.currentTarget).get("q") ?? ""));
    startTransition(() => router.push(address(words, shownOffers)));
  };
  const toggleOffers = () => {
    const next = !shownOffers;
    track("filter", { slug: "search", offers: next });
    startTransition(() => {
      setShownOffers(next);
      router.replace(address(q, next), { scroll: false });
    });
  };
  return (
    <>
      <div className={SEARCH_ROW}>
        <form action="/search" role="search" onSubmit={search} className={SEARCH_FIELD}>
          <Search aria-hidden strokeWidth={1.5} className="size-5 shrink-0 text-muted-foreground" />
          <input
            name="q"
            type="search"
            defaultValue={q}
            aria-label="Search the store"
            placeholder="Search the store"
            enterKeyHint="search"
            maxLength={SEARCH_MAX}
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
          />
          {/* New words keep Offers as it is, scripts or not. */}
          {shownOffers ? <input type="hidden" name="offers" value="1" /> : null}
          <button type="submit" className={cn(PILL, "min-h-11 shrink-0 px-4")}>
            {pending ? "Searching" : "Search"}
          </button>
        </form>
        {q ? <OffersChip on={shownOffers} onToggle={toggleOffers} /> : null}
      </div>
      <div aria-busy={pending} className={cn("transition-opacity duration-200 motion-reduce:transition-none", pending && "opacity-50")}>
        {children}
      </div>
    </>
  );
}
