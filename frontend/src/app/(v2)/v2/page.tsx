import type { Metadata } from "next";

import { JsonLd } from "@/components/shared/json-ld";
import { loadHome, loadPageList } from "@/lib/api/pages-load";
import { loadProducts } from "@/lib/api/products-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { legacyHomeSections } from "@/lib/sections/legacy";
import { homeJsonLd, RETURNS_PAGE } from "@/lib/seo/json-ld";
import { closedHomeRobots } from "@/lib/seo/meta";
import { V2Home } from "@/v2/home/v2-home";

// Set per page: a canonical in the layout would be inherited by every route. While Opening soon, the home page alone
// stays listable in search (R1).
export async function generateMetadata(): Promise<Metadata> {
  const result = await loadSite();
  // A team preview keeps the layout's noindex.
  const robots = result.state === "ready" && !result.site.preview ? closedHomeRobots(result.site.mode.state) : undefined;
  return { alternates: { canonical: "/" }, ...(robots ? { robots } : {}) };
}

/** The new store's home page (Phase 19d), drawn by V2Home. */
export default async function HomePage() {
  const [result, published, pages] = await Promise.all([loadSite(), loadHome(), loadPageList()]);
  if (result.state !== "ready") return null; // the shell shows the right message
  const { site } = result;
  // No sections published: the home page is the old home, built from the old home fields.
  let sections = published;
  if (sections.length === 0) {
    const [first] = await loadProducts();
    sections = legacyHomeSections(site.home, first?.image ? first.slug : undefined, site.brand.name);
  }
  return (
    <>
      <JsonLd data={homeJsonLd(site, env.NEXT_PUBLIC_SITE_URL, pages.some((p) => p.slug === RETURNS_PAGE))} />
      <V2Home site={site} sections={sections} page="home" />
    </>
  );
}
