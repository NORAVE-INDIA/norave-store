"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { track } from "@/lib/analytics/track";
import { cleanSearch, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import type { SearchPart } from "@/lib/api/collections";
import { withSide } from "@/lib/side/side";
import { useAskSide } from "@/lib/side/side-store";

import { forgetSearch, readRecent, rememberSearch } from "./recent-searches";
import { useSearch } from "./use-search";

/**
 * What every search panel does with the words typed, today's and the new store's alike: results as the shopper types,
 * the recent searches on this device, See all on the search page, and a result opened (kept for next time and counted).
 * replace is for a panel that took its own Back step (the new store's sheet): See all then takes that step's place.
 * ai and drop go to the search (see useSearch); See all carries drop to the search page.
 */
export function useSearchPanel(
  text: string,
  onClose: () => void,
  { replace = false, ai = false, drop = [] }: { replace?: boolean; ai?: boolean; drop?: SearchPart[] } = {},
) {
  const router = useRouter();
  const side = useAskSide();
  const [recent, setRecent] = useState<string[]>(readRecent);
  const search = useSearch(text, { ai, drop });
  const term = cleanSearch(text);
  const ready = searchLength(term) >= SEARCH_MIN;

  const remember = () => {
    if (ready) setRecent(rememberSearch(term));
  };
  const seeAll = () => {
    if (!ready) return;
    remember();
    onClose();
    const params = new URLSearchParams({ q: term });
    for (const part of drop) params.append("drop", part);
    const to = withSide(`/search?${params}`, side);
    if (replace) router.replace(to);
    else router.push(to);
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
