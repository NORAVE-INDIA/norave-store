import { cleanSearch, readQuery, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { isSearchPart, type SearchPart, type SearchResult } from "@/lib/api/collections";

import { loadSite } from "@/lib/api/site";
import { pageAsks } from "@/lib/side/page-asks";
import type { Side } from "@/lib/side/side";

import { searchAll } from "./search-all";

type Params = PageProps<"/search">["searchParams"];

/** The search page shows this many pieces at most; more words narrow it down. */
export const SEARCH_RESULTS = 24;

/** The words searched for, cleaned as the API expects them. */
export async function searchWords(searchParams: Params): Promise<string> {
  const q = (await searchParams).q;
  return cleanSearch(Array.isArray(q) ? (q[0] ?? "") : (q ?? ""));
}

/** `side` is the half the address asks for (for=women); without one the search reads the whole store. */
export type SearchPageData = { q: string; offers: boolean; drop: SearchPart[]; side?: Side; result: SearchResult | null; failed: boolean };

/**
 * The search page's answer, today's and the new store's. Offers and the parts a shopper closed are read only where
 * the page can show them (the new store, v2), so a shared link never narrows a page that cannot say so. There, a
 * long search is read by Groq: the page opens only when a search is sent, never per key.
 */
export async function loadSearch(searchParams: Params, v2: boolean): Promise<SearchPageData> {
  const q = await searchWords(searchParams);
  const params = await searchParams;
  const offers = v2 && readQuery(params).offers;
  const closed = params.drop;
  const drop = v2 ? [...new Set((Array.isArray(closed) ? closed : closed ? [closed] : []).filter(isSearchPart))] : [];
  const site = v2 && params.for ? await loadSite() : null;
  const side = await pageAsks(params.for, site?.state === "ready" ? site.site.women.state : undefined);
  const picks = { q, offers, drop, side };
  if (searchLength(q) < SEARCH_MIN) return { ...picks, result: null, failed: false };
  try {
    return { ...picks, result: await searchAll(q, SEARCH_RESULTS, { side, offers, ai: v2, drop }), failed: false };
  } catch {
    return { ...picks, result: null, failed: true };
  }
}
