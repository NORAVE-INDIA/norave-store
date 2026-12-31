import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { apiGet } from "@/lib/api/client";
import { listCollections } from "@/lib/api/collections";
import { getLooks } from "@/lib/api/looks";
import { listProducts } from "@/lib/api/products";
import { pageListSchema, storiesOf } from "@/lib/api/sections";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { buildSitemapEntries, collectSlugs } from "@/lib/seo/sitemap";
import { HERS, HIS_LOOKBOOK } from "@/lib/side/side";

/** A product or page list failure throws on purpose, for the same reason. Built from the store API on each request, so a product published or removed in Mission Control shows up at once. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const images = new Map<string, string>();
  const changed = new Map<string, string>();
  const [site, slugs, pages, collections] = await Promise.all([
    loadSite(),
    collectSlugs((cursor) => listProducts({ cursor, limit: 48 }), images, changed),
    apiGet("/v1/pages", pageListSchema).then((r) => r.pages),
    listCollections(),
  ]);
  // An outage must not look like "everything was removed": fail with a 5xx so crawlers keep their last good copy.
  if (site.state === "unavailable") throw new Error("Sitemap: site content is unavailable");
  const contact = site.state === "ready" ? site.site.contact : null;
  const hasContact = Boolean(contact?.email);
  // While the store is closed from Mission Control only the home page is listed: every address shows the same page.
  const closed = site.state === "ready" && site.site.mode.state !== "open";
  const stories = storiesOf(pages);
  const women = !closed && site.state === "ready" && site.site.women.state === "everyone";
  const herStories = women && storiesOf(pages, "women").length > 0;
  const hisLooks = !closed && (await getLooks("men")).length > 0;
  const herLooks = women && (await getLooks("women")).length > 0;
  return buildSitemapEntries({
    siteUrl: env.NEXT_PUBLIC_SITE_URL,
    slugs: closed ? [] : slugs,
    pageSlugs: closed ? [] : pages.map((p) => p.slug),
    collectionSlugs: closed ? [] : collections.map((c) => c.slug),
    hasContact: closed ? false : hasContact,
    images,
    changed,
    pageChanged: new Map(pages.flatMap((p) => (p.changed ? [[p.slug, p.changed] as const] : []))),
    journal: closed ? undefined : storiesOf(pages, women ? "men" : undefined)[0]?.story.date,
    sidePaths: [...(hisLooks ? [HIS_LOOKBOOK] : []), ...(women ? [HERS.home, HERS.shop, ...(herLooks ? [HERS.lookbook] : []), ...(herStories ? [HERS.journal] : [])] : [])],
    covers: new Map(stories.map((p) => [p.slug, p.story.image])),
  });
}
