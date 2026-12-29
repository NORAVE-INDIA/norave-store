import type { Metadata } from "next";

import { CollectionsBody } from "@/features/collections/collections-body";
import { collectionsLabel } from "@/lib/api/collection-query";
import { loadCollections } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { houseShare } from "@/lib/seo/house";
import { listDescription, socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata(): Promise<Metadata> {
  const [site, list, images] = await Promise.all([loadSite(), loadCollections(), houseShare()]);
  const ready = site.state === "ready" ? site.site : null;
  const title = collectionsLabel(ready);
  const description = ready ? listDescription(`The collections of ${ready.brand.name}`, list.state === "ready" ? list.collections : []) : "";
  return {
    title,
    description: description || undefined,
    alternates: { canonical: "/collections" },
    ...socialMetadata({ siteName: ready?.brand.name ?? title, title, description, url: "/collections", images }),
  };
}

/** Every live collection in the owner's order, each with its cover. */
export default function CollectionsPage() {
  return <CollectionsBody />;
}
