import type { Metadata } from "next";

import { CollectionsBody } from "@/features/collections/collections-body";
import { collectionsLabel } from "@/lib/api/collection-query";
import { loadSite } from "@/lib/api/site";
import { socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata(): Promise<Metadata> {
  const site = await loadSite();
  const ready = site.state === "ready" ? site.site : null;
  const title = collectionsLabel(ready);
  return {
    title,
    alternates: { canonical: "/collections" },
    ...socialMetadata({ siteName: ready?.brand.name ?? title, title, description: "", url: "/collections", images: [] }),
  };
}

/** Every live collection in the owner's order, each with its cover. */
export default function CollectionsPage() {
  return <CollectionsBody />;
}
