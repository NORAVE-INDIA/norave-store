import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { listProducts } from "@/lib/api/products";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { buildSitemapEntries, collectSlugs } from "@/lib/seo/sitemap";

/** A product API failure throws on purpose, for the same reason. Built from the store API on each request, so a product published or removed in Mission Control shows up at once. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [site, slugs] = await Promise.all([
    loadSite(),
    collectSlugs((cursor) => listProducts({ cursor, limit: 48 })),
  ]);
  // An outage must not look like "everything was removed": fail with a 5xx so crawlers keep their last good copy.
  if (site.state === "unavailable") throw new Error("Sitemap: site content is unavailable");
  const contact = site.state === "ready" ? site.site.contact : null;
  const hasContact = Boolean(contact && (contact.email || contact.grievance.name));
  // While the store is closed from Mission Control only the home page is listed: every address shows the same page.
  const closed = site.state === "ready" && site.site.mode.state !== "open";
  return buildSitemapEntries({ siteUrl: env.NEXT_PUBLIC_SITE_URL, slugs: closed ? [] : slugs, hasContact: closed ? false : hasContact });
}
