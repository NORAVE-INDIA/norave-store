"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { track } from "@/lib/analytics/track";
import { cleanSearch, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";

import { forgetSearch, readRecent, rememberSearch } from "./recent-searches";
import { useSearch } from "./use-search";

/**
 * What every search panel does with the words typed, today's and the new store's alike: results as the shopper types,
 * the recent searches on this device, See all on the search page, and a result opened (kept for next time and counted).
 */
export function useSearchPanel(text: string, onClose: () => void) {
  const router = useRouter();
  const [recent, setRecent] = useState<string[]>(readRecent);
  const search = useSearch(text);
  const term = cleanSearch(text);
  const ready = searchLength(term) >= SEARCH_MIN;

  const remember = () => {
    if (ready) setRecent(rememberSearch(term));
  };
  const seeAll = () => {
    if (!ready) return;
    remember();
    onClose();
    router.push(`/search?q=${encodeURIComponent(term)}`);
  };
  // A result was opened: the search is kept for next time and counted (See all is counted by the search page).
  const opened = () => {
    remember();
    if (ready) track("search", { q: term, results: search.result?.total ?? 0 });
    onClose();
  };
  const forget = (t: string) => setRecent(forgetSearch(t));

  return { search, term, ready, recent, seeAll, opened, forget };
}
