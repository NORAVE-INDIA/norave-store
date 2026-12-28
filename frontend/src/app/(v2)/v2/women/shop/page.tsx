import type { Metadata } from "next";

import { ShopBody } from "@/features/collections/shop-body";
import { hasFilters, readQuery } from "@/lib/api/collection-query";
import { herMetadata } from "@/v2/women/meta";
import { HER_COLLECTION } from "@/v2/women/shop/dress";

type Props = PageProps<"/v2/women/shop">;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [picks, meta] = await Promise.all([searchParams, herMetadata("shop")]);
  // A filtered list is the same page narrowed down: search engines keep only the plain one.
  return hasFilters(readQuery(picks)) ? { ...meta, robots: { index: false, follow: true } } : meta;
}

/** The women's shop: every piece made for women or for everyone. */
export default function WomenShopPage({ searchParams }: Props) {
  return <ShopBody searchParams={searchParams} dress={HER_COLLECTION} hers />;
}
