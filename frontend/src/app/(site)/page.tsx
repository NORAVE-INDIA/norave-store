import type { Metadata } from "next";

import { SectionList } from "@/components/sections/section-list";
import { JsonLd } from "@/components/shared/json-ld";
import { env } from "@/lib/env";
import { loadSite } from "@/lib/api/site";
import { loadHome } from "@/lib/api/pages-load";
import { loadProducts } from "@/lib/api/products-load";
import { legacyHomeSections } from "@/lib/sections/legacy";
import { homeJsonLd } from "@/lib/seo/json-ld";

// Set per page: a canonical in the layout would be inherited by every route.
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [result, published] = await Promise.all([loadSite(), loadHome()]);
  if (result.state !== "ready") return null; // the shell shows the right message
  // No sections published: the home page is the old home, built from the old home fields.
  let sections = published;
  if (sections.length === 0) {
    const [first] = await loadProducts();
    sections = legacyHomeSections(result.site.home, first?.image ? first.slug : undefined, result.site.brand.name);
  }
  return (
    <>
      <JsonLd data={homeJsonLd(result.site, env.NEXT_PUBLIC_SITE_URL)} />
      <SectionList sections={sections} page="home" notify={result.site.notify} />
    </>
  );
}
