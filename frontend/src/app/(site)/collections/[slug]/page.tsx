import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { CollectionView } from "@/features/collections/collection-view";
import { collectionsLabel, DEFAULT_QUERY, hasFilters, queryString, readQuery } from "@/lib/api/collection-query";
import { loadCollection } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, collectionJsonLd } from "@/lib/seo/json-ld";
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

export default async function CollectionPage({ params, searchParams }: Props) {
  const [{ slug }, picks] = await Promise.all([params, searchParams]);
  const query = readQuery(picks);
  const [result, site] = await Promise.all([loadCollection(slug, queryString(query)), loadSite()]);
  // An unknown or hidden collection is a real 404 with the header and footer (the proxy answers the status first).
  if (result.state === "missing") notFound();
  if (result.state === "unavailable") return <LoadFailed title="This collection could not load." />;
  const { page } = result;
  const label = collectionsLabel(site.state === "ready" ? site.site : null);
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const trail = [
    { name: "Home", path: "/" },
    { name: label, path: "/collections" },
    { name: page.collection.name, path: `/collections/${page.collection.slug}` },
  ];
  return (
    <>
      <JsonLd data={collectionJsonLd(page, siteUrl)} />
      <JsonLd data={breadcrumbJsonLd(trail, siteUrl)} />
      <CollectionView page={page} query={query} trail={[{ label, href: "/collections" }]} notify={site.state === "ready" ? site.site.notify : undefined} />
    </>
  );
}
