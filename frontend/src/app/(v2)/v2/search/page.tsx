import { loadSearch, SEARCH_RESULTS } from "@/features/search/load-search";
import { V2SearchPage } from "@/v2/search/search-page";

export { generateMetadata } from "@/app/(site)/search/page";

/** Search in the new store (Phase 19e3): every result for the words, with Offers beside the field. */
export default async function SearchPage({ searchParams }: PageProps<"/v2/search">) {
  return <V2SearchPage data={await loadSearch(searchParams, true)} shown={SEARCH_RESULTS} />;
}
