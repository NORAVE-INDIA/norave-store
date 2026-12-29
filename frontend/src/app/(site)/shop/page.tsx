import type { Metadata } from "next";

import { ShopBody } from "@/features/collections/shop-body";
import { hasFilters, readQuery, shopLabel } from "@/lib/api/collection-query";
import { loadCollections } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { houseShare } from "@/lib/seo/house";
import { listDescription, socialMetadata } from "@/lib/seo/meta";

type Props = PageProps<"/shop">;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [picks, site, list, images] = await Promise.all([searchParams, loadSite(), loadCollections(), houseShare()]);
  const ready = site.state === "ready" ? site.site : null;
  const title = shopLabel(ready);
  const description = ready ? listDescription(`Every piece from ${ready.brand.name}`, list.state === "ready" ? list.collections : []) : "";
  return {
    title,
    description: description || undefined,
    alternates: { canonical: "/shop" },
    // A filtered list is the same page narrowed down: search engines keep only the plain one.
    ...(hasFilters(readQuery(picks)) ? { robots: { index: false, follow: true } } : {}),
    ...socialMetadata({ siteName: ready?.brand.name ?? title, title, description, url: "/shop", images }),
  };
}

/** The shop: every live piece, with the filters, sorts and Load more of a collection page. Named from the menu. */
export default function ShopPage({ searchParams }: Props) {
  return <ShopBody searchParams={searchParams} />;
}
