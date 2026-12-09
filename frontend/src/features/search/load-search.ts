import { cleanSearch, readQuery, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { type SearchResult, searchStore } from "@/lib/api/collections";

type Params = PageProps<"/search">["searchParams"];

/** The search page shows this many pieces at most; more words narrow it down. */
export const SEARCH_RESULTS = 24;

/** The words searched for, cleaned as the API expects them. */
export async function searchWords(searchParams: Params): Promise<string> {
  const q = (await searchParams).q;
  return cleanSearch(Array.isArray(q) ? (q[0] ?? "") : (q ?? ""));
}

export type SearchPageData = { q: string; offers: boolean; result: SearchResult | null; failed: boolean };

/**
 * The search page's answer, today's and the new store's. Offers is read only where the page has its chip to show
 * it (the new store), so a shared link never narrows a page that cannot say so.
 */
export async function loadSearch(searchParams: Params, withOffers: boolean): Promise<SearchPageData> {
  const q = await searchWords(searchParams);
  const offers = withOffers && readQuery(await searchParams).offers;
  if (searchLength(q) < SEARCH_MIN) return { q, offers, result: null, failed: false };
  try {
    return { q, offers, result: await searchStore(q, SEARCH_RESULTS, { offers }), failed: false };
  } catch {
    return { q, offers, result: null, failed: true };
  }
}
