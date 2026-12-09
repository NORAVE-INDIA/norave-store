import type { Metadata } from "next";

import { CollectionBody } from "@/features/collections/collection-body";
import { DEFAULT_QUERY, hasFilters, queryString, readQuery } from "@/lib/api/collection-query";
import { loadCollection } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { collectionSearch, shareImages, socialMetadata } from "@/lib/seo/meta";

type Props = PageProps<"/collections/[slug]">;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, picks] = await Promise.all([params, searchParams]);
  const result = await loadCollection(slug, queryString(DEFAULT_QUERY));
  if (result.state !== "ready") return { title: "Collection", robots: { index: false }, openGraph: null, twitter: null };
  const { collection, products } = result.page;
  const site = await loadSite();
  const { title, description } = collectionSearch(collection);
  const url = `/collections/${collection.slug}`;
  const cover = collection.cover ?? products.find((p) => p.image)?.image ?? null;
  return {
    title,
    description: description || undefined,
    alternates: { canonical: url },
    // A filtered list is the same page narrowed down: search engines keep only the plain one.
    ...(hasFilters(readQuery(picks)) ? { robots: { index: false, follow: true } } : {}),
    ...socialMetadata({ siteName: site.state === "ready" ? site.site.brand.name : collection.name, title, description, url, images: cover ? shareImages([cover]) : [] }),
  };
}

/** One collection: where it sits, its name, words and cover, then its pieces with their filters. */
export default function CollectionPage({ params, searchParams }: Props) {
  return <CollectionBody params={params} searchParams={searchParams} />;
}
