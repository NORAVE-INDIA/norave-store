import type { Metadata } from "next";

import { PreviewBar } from "@/components/layout/preview-bar";
import { SiteFrame } from "@/components/layout/site-frame";
import { StatusPage } from "@/components/layout/status-page";
import { SectionList } from "@/components/sections/section-list";
import { loadPreview } from "@/lib/api/preview";
import { loadProducts } from "@/lib/api/products-load";
import { legacyHomeSections } from "@/lib/sections/legacy";

// Never in search results, never shown as a link preview, whatever the token says.
export const metadata: Metadata = {
  title: { absolute: "Preview" },
  robots: { index: false, follow: false },
  openGraph: null,
  twitter: null,
};

/**
 * The draft of the store, for someone holding a link from Mission Control (/preview?t=...). The link is read on
 * each visit and checked by the API, nothing here is cached. The draft's own site is shown even when the store is
 * closed to shoppers. Shows the draft's home page, as it would look once published.
 */
export default async function PreviewPage({ searchParams }: PageProps<"/preview">) {
  const { t } = await searchParams;
  const result = await loadPreview(typeof t === "string" ? t : null);

  if (result.state === "ended") {
    return <StatusPage title="This preview has ended." body="Open it again from Mission Control." />;
  }
  if (result.state === "unavailable") {
    return <StatusPage title="The preview could not load." body="Please try again in a moment." />;
  }

  const { site, home, back } = result;
  let sections = home;
  if (sections.length === 0) {
    // Same as the store's home page: no sections yet means the old home, built from the old home fields.
    const [first] = await loadProducts();
    sections = legacyHomeSections(site.home, first?.image ? first.slug : undefined, site.brand.name);
  }
  return (
    <>
      <PreviewBar back={back} />
      {/* A draft preview is never counted as a visit. */}
      <SiteFrame site={site} counted={false}>
        <SectionList sections={sections} page="home" notify={site.notify} />
      </SiteFrame>
    </>
  );
}
