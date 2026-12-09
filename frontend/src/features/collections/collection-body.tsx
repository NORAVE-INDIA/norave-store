import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { collectionsLabel, queryString, readQuery } from "@/lib/api/collection-query";
import { loadCollection } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, collectionJsonLd } from "@/lib/seo/json-ld";

import { type CollectionDress, CollectionView } from "./collection-view";

/** One collection page, today's or the new store's by its dress: where it sits, its words and cover, then its pieces. */
export async function CollectionBody({ params, searchParams, dress }: Pick<PageProps<"/collections/[slug]">, "params" | "searchParams"> & { dress?: CollectionDress }) {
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
      <CollectionView page={page} query={query} trail={[{ label, href: "/collections" }]} notify={site.state === "ready" ? site.site.notify : undefined} dress={dress} />
    </>
  );
}
