import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { HeadingRise } from "@/components/shared/heading-rise";
import { JsonLd } from "@/components/shared/json-ld";
import { CollectionTile } from "@/features/collections/collection-tile";
import { collectionsLabel } from "@/lib/api/collection-query";
import { loadCollections } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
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
export default async function CollectionsPage() {
  const [result, site] = await Promise.all([loadCollections(), loadSite()]);
  if (result.state === "unavailable") return <LoadFailed title="The collections could not load." />;
  // With no collection on the store there is no page (the proxy answers the 404 status first).
  if (result.collections.length === 0) notFound();
  const label = collectionsLabel(site.state === "ready" ? site.site : null);
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: label, path: "/collections" }], env.NEXT_PUBLIC_SITE_URL)} />
      <section className="container-page py-12 md:py-20">
        <HeadingRise as="h1" text={label} immediate className="font-luxe text-[clamp(2.75rem,7vw,5.5rem)] leading-[0.98] font-light text-balance text-ink" />
        <ul className="mt-12 grid list-none grid-cols-1 gap-x-6 gap-y-14 sm:grid-cols-2 md:mt-16 lg:gap-x-10 xl:grid-cols-3">
          {result.collections.map((collection, i) => (
            <CollectionTile key={collection.slug} collection={collection} priority={i < 2} />
          ))}
        </ul>
      </section>
    </>
  );
}
