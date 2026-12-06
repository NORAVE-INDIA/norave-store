import type { Metadata } from "next";

import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { CollectionView } from "@/features/collections/collection-view";
import { hasFilters, queryString, readQuery, shopLabel } from "@/lib/api/collection-query";
import { loadShop } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, collectionJsonLd } from "@/lib/seo/json-ld";
import { siteDescription, socialMetadata } from "@/lib/seo/meta";

type Props = PageProps<"/shop">;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [picks, site] = await Promise.all([searchParams, loadSite()]);
  const ready = site.state === "ready" ? site.site : null;
  const title = shopLabel(ready);
  // The owner's site description, else the home words, as the home page does (14e: Shop had none when it was empty).
  const description = ready ? siteDescription(ready) : "";
  return {
    title,
    description: description || undefined,
    alternates: { canonical: "/shop" },
    // A filtered list is the same page narrowed down: search engines keep only the plain one.
    ...(hasFilters(readQuery(picks)) ? { robots: { index: false, follow: true } } : {}),
    ...socialMetadata({ siteName: ready?.brand.name ?? title, title, description, url: "/shop", images: [] }),
  };
}

/** The shop: every live piece, with the filters, sorts and Load more of a collection page. Named from the menu. */
export default async function ShopPage({ searchParams }: Props) {
  const query = readQuery(await searchParams);
  const [result, site] = await Promise.all([loadShop(queryString(query)), loadSite()]);
  if (result.state !== "ready") return <LoadFailed title="The shop could not load." />;
  const ready = site.state === "ready" ? site.site : null;
  const page = { ...result.page, collection: { ...result.page.collection, name: shopLabel(ready) } };
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  return (
    <>
      <JsonLd data={collectionJsonLd(page, siteUrl, "/shop")} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: page.collection.name, path: "/shop" }], siteUrl)} />
      <CollectionView page={page} query={query} trail={[]} source="/api/shop" notify={ready?.notify} />
    </>
  );
}
