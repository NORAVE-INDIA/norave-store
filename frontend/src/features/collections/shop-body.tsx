import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { queryString, readQuery, shopLabel } from "@/lib/api/collection-query";
import { loadShop } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, collectionJsonLd } from "@/lib/seo/json-ld";

import { type CollectionDress, CollectionView } from "./collection-view";

/** The shop, today's or the new store's by its dress: every live piece, with a collection page's filters, sorts and Load more. Named from the menu. */
export async function ShopBody({ searchParams, dress }: Pick<PageProps<"/shop">, "searchParams"> & { dress?: CollectionDress }) {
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
      <CollectionView page={page} query={query} trail={[]} source="/api/shop" notify={ready?.notify} dress={dress} />
    </>
  );
}
