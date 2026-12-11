import { loadSearch, SEARCH_RESULTS } from "@/features/search/load-search";
import { loadTrending } from "@/lib/api/trending";
import { V2SearchPage } from "@/v2/search/search-page";

export { generateMetadata } from "@/app/(site)/search/page";

/**
 * Search in the new store (Phase 19e3): every result for the words, with Offers beside the field. Before any words
 * it shows the trending pieces, read only then.
 */
export default async function SearchPage({ searchParams }: PageProps<"/v2/search">) {
  const data = await loadSearch(searchParams, true);
  const trending = data.q ? null : await loadTrending();
  return <V2SearchPage data={data} shown={SEARCH_RESULTS} trending={trending} />;
}
