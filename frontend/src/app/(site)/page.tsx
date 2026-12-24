import type { Metadata } from "next";

import { SectionList } from "@/components/sections/section-list";
import { JsonLd } from "@/components/shared/json-ld";
import { env } from "@/lib/env";
import { loadSite } from "@/lib/api/site";
import { loadHome, loadPageList } from "@/lib/api/pages-load";
import { loadProducts } from "@/lib/api/products-load";
import { legacyHomeSections } from "@/lib/sections/legacy";
import { homeJsonLd, RETURNS_PAGE } from "@/lib/seo/json-ld";
import { closedHomeRobots } from "@/lib/seo/meta";

// Set per page: a canonical in the layout would be inherited by every route. While Opening soon, the home page alone
// stays listable in search (R1).
export async function generateMetadata(): Promise<Metadata> {
  const result = await loadSite();
  // A team preview keeps the layout's noindex.
  const robots = result.state === "ready" && !result.site.preview ? closedHomeRobots(result.site.mode.state) : undefined;
  return { alternates: { canonical: "/" }, ...(robots ? { robots } : {}) };
}

export default async function HomePage() {
  const [result, published, pages] = await Promise.all([loadSite(), loadHome(), loadPageList()]);
  if (result.state !== "ready") return null; // the shell shows the right message
  // No sections published: the home page is the old home, built from the old home fields.
  let sections = published;
  if (sections.length === 0) {
    const [first] = await loadProducts();
    sections = legacyHomeSections(result.site.home, first?.image ? first.slug : undefined, result.site.brand.name);
  }
  return (
    <>
      <JsonLd data={homeJsonLd(result.site, env.NEXT_PUBLIC_SITE_URL, pages.some((p) => p.slug === RETURNS_PAGE))} />
      <SectionList sections={sections} page="home" notify={result.site.notify} />
    </>
  );
}
