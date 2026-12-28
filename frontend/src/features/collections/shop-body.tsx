import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { queryString, readQuery, shopLabel } from "@/lib/api/collection-query";
import { loadShop } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, collectionJsonLd } from "@/lib/seo/json-ld";
import { HERS, hisSide, SIDE_NAME } from "@/lib/side/side";

import { type CollectionDress, CollectionView } from "./collection-view";

type Props = Pick<PageProps<"/shop">, "searchParams"> & { dress?: CollectionDress; /** Her shop, /women/shop. */ hers?: boolean };

/**
 * The shop, today's or the new store's by its dress: every live piece, with a collection page's filters, sorts and
 * Load more. Named from the menu. Once her side is open to everyone each side's shop holds its own pieces, and the other
 * side's are one line away.
 */
export async function ShopBody({ searchParams, dress, hers = false }: Props) {
  const query = readQuery(await searchParams);
  const site = await loadSite();
  const state = site.state === "ready" ? site.site.women.state : "off";
  const side = hers ? "women" : hisSide(state);
  const result = await loadShop(queryString(query), side);
  if (result.state !== "ready") return <LoadFailed title="The shop could not load." />;
  const ready = site.state === "ready" ? site.site : null;
  const page = { ...result.page, collection: { ...result.page.collection, name: shopLabel(ready) } };
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const path = hers ? HERS.shop : "/shop";
  const home = hers ? { name: SIDE_NAME.women, path: HERS.home } : { name: "Home", path: "/" };
  return (
    <>
      <JsonLd data={collectionJsonLd(page, siteUrl, path)} />
      <JsonLd data={breadcrumbJsonLd([home, { name: page.collection.name, path }], siteUrl)} />
      <CollectionView page={page} query={query} trail={[]} source="/api/shop" notify={ready?.notify} dress={dress} side={side} otherHref={hers ? "/shop" : HERS.shop} />
    </>
  );
}
