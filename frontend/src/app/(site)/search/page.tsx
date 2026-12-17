import { Search } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";

import { loadSearch, SEARCH_RESULTS, searchWords } from "@/features/search/load-search";
import { SearchPageResults } from "@/features/search/search-results";
import { SEARCH_MAX } from "@/lib/api/collection-query";

type Props = PageProps<"/search">;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = await searchWords(searchParams);
  // Search results are never listed by search engines.
  return { title: q ? `Search: ${q}` : "Search", robots: { index: false, follow: true }, openGraph: null, twitter: null };
}

export default async function SearchPage({ searchParams }: Props) {
  const { q, result, failed } = await loadSearch(searchParams, false);
  return (
    <section className="container-page flex flex-1 flex-col py-12 md:py-16">
      <h1 className="font-luxe text-[clamp(2.25rem,6vw,4.5rem)] leading-[1.02] font-light text-balance text-ink">{q ? `Results for “${q}”` : "Search"}</h1>
      <Form action="/search" role="search" className="mt-8 flex max-w-xl items-center gap-3 border-b border-border-strong transition-colors duration-(--duration-base) focus-within:border-foreground">
        <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
        <input
          name="q"
          type="search"
          defaultValue={q}
          aria-label="Search the store"
          placeholder="Search the store"
          enterKeyHint="search"
          maxLength={SEARCH_MAX}
          autoComplete="off"
          className="min-h-12 min-w-0 flex-1 bg-transparent text-lg text-foreground outline-none placeholder:text-muted-foreground"
        />
        <button type="submit" className="tracking-label inline-flex min-h-11 items-center gap-1.5 px-2 text-[0.7rem] uppercase text-foreground transition-[scale] duration-(--duration-fast) active:scale-[0.97]">
          <Search aria-hidden strokeWidth={1.5} className="size-4" />
          Search
        </button>
      </Form>
      {failed ? (
        <p role="status" className="mt-12 text-muted-foreground">
          Search could not load. Please try again in a moment.
        </p>
      ) : null}
      {result ? <SearchPageResults result={result} shown={SEARCH_RESULTS} /> : null}
    </section>
  );
}
