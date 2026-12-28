import { notFound } from "next/navigation";
import type { ComponentType } from "react";

import { LoadFailed } from "@/components/layout/load-failed";
import { HeadingRise } from "@/components/shared/heading-rise";
import { JsonLd } from "@/components/shared/json-ld";
import { collectionsLabel } from "@/lib/api/collection-query";
import type { CollectionCard } from "@/lib/api/collections";
import { loadCollections } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { pageAsks } from "@/lib/side/page-asks";
import type { Side } from "@/lib/side/side";

import { CollectionTile } from "./collection-tile";

/** The page of every collection's dress: the new store passes its own title, grid and tile; what it shows stays one. */
export type CollectionsDress = {
  page: string;
  title: string;
  grid: string;
  Tile: ComponentType<{ collection: CollectionCard; priority?: boolean; side?: Side }>;
};
export const TODAY_COLLECTIONS: CollectionsDress = {
  page: "container-page py-12 md:py-20",
  title: "font-luxe text-[clamp(2.75rem,7vw,5.5rem)] leading-[0.98] font-light text-balance text-ink",
  grid: "mt-12 grid list-none grid-cols-1 gap-x-6 gap-y-14 sm:grid-cols-2 md:mt-16 lg:gap-x-10 xl:grid-cols-3",
  Tile: CollectionTile,
};

/** Every live collection in the owner's order, each with its cover; today's or the new store's by its dress. for=women shows each one's women's half. */
export async function CollectionsBody({ dress = TODAY_COLLECTIONS, said }: { dress?: CollectionsDress; said?: string | string[] }) {
  const site = await loadSite();
  const side = await pageAsks(said, site.state === "ready" ? site.site.women.state : "off");
  const result = await loadCollections(side);
  if (result.state === "unavailable") return <LoadFailed title="The collections could not load." />;
  // With no collection on the store there is no page (the proxy answers the 404 status first).
  if (result.collections.length === 0) notFound();
  const label = collectionsLabel(site.state === "ready" ? site.site : null);
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: label, path: "/collections" }], env.NEXT_PUBLIC_SITE_URL)} />
      <section className={dress.page}>
        <HeadingRise as="h1" text={label} immediate className={dress.title} />
        <ul className={dress.grid}>
          {result.collections.map((collection, i) => (
            <dress.Tile key={collection.slug} collection={collection} priority={i < 2} side={side} />
          ))}
        </ul>
      </section>
    </>
  );
}
