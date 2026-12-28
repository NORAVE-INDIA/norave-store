import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { collectionsLabel, queryString, readQuery } from "@/lib/api/collection-query";
import { loadCollection } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, collectionJsonLd } from "@/lib/seo/json-ld";

import { pageAsks } from "@/lib/side/page-asks";
import { otherSide, withSide } from "@/lib/side/side";

import { type CollectionDress, CollectionView } from "./collection-view";

type Props = Pick<PageProps<"/collections/[slug]">, "params" | "searchParams"> & { dress?: CollectionDress; /** The dress of the women's half, for=women. */ herDress?: CollectionDress };

/**
 * One collection page, today's or the new store's by its dress: where it sits, its words and cover, then its pieces. With
 * a side in the address (for=women) it is that side's half; without one it is all of it, the page search engines keep.
 */
export async function CollectionBody({ params, searchParams, dress, herDress }: Props) {
  const [{ slug }, picks] = await Promise.all([params, searchParams]);
  const query = readQuery(picks);
  const site = await loadSite();
  const side = await pageAsks(picks.for, site.state === "ready" ? site.site.women.state : "off");
  const result = await loadCollection(slug, queryString(query), side);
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
      <CollectionView page={page} query={query} trail={[{ label, href: withSide("/collections", side ?? null) }]} notify={site.state === "ready" ? site.site.notify : undefined} dress={side === "women" && herDress ? herDress : dress} side={side} otherHref={side && withSide(`/collections/${slug}`, otherSide(side))} />
    </>
  );
}
