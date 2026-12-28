import type { Metadata } from "next";
import { connection } from "next/server";

import { PreviewBar } from "@/components/layout/preview-bar";
import { SiteFrame } from "@/components/layout/site-frame";
import { StatusLook, StatusPage } from "@/components/layout/status-page";
import { SectionList } from "@/components/sections/section-list";
import { loadPreview } from "@/lib/api/preview";
import { loadProducts } from "@/lib/api/products-load";
import { loadSite } from "@/lib/api/site";
import { legacyHomeSections } from "@/lib/sections/legacy";
import { previewSeason } from "@/lib/season";
import { askedSide } from "@/lib/side/side";
import { localDesign } from "@/lib/store-design";
import { V2Home } from "@/v2/home/v2-home";
import { herFirstSections } from "@/v2/women/first-sections";

// Never in search results, never shown as a link preview, whatever the token says.
export const metadata: Metadata = {
  title: { absolute: "Preview" },
  robots: { index: false, follow: false },
  openGraph: null,
  twitter: null,
};

// This page waits on purpose: the link is checked with the API on each visit and nothing is kept, so it never opens as
// an instant shell (Next asks pages like this to say so).
export const instant = false;

/**
 * The draft of the store, for someone holding a link from Mission Control (/preview?t=...). The link is read on
 * each visit and checked by the API, nothing here is cached. The draft's own site is shown even when the store is
 * closed to shoppers. Shows the draft's home page, as it would look once published: in the new store's look when the
 * draft's design switch shows it to the team or to everyone (only the team holds preview links). With for=women it is the
 * draft of her front page, even while her side is off, so it can be seen before it opens.
 */
export default async function PreviewPage({ searchParams }: PageProps<"/preview">) {
  // Read on every visit: the season notes the time it was read, which no page built ahead may do.
  await connection();
  const { t, look, for: said } = await searchParams;
  const result = await loadPreview(typeof t === "string" ? t : null);

  if (result.state !== "ready") {
    // No draft to read, so the live store decides the look. The link is not proven, so the new look only once everyone
    // sees it: a forwarded old link must not show the team's unreleased store.
    const live = await loadSite();
    const site = live.state === "ready" ? live.site : null;
    const v2 = site ? localDesign(site.design) === "everyone" : false;
    const [title, body] =
      result.state === "ended"
        ? ["This preview has ended.", "Open it again from Mission Control."]
        : ["The preview could not load.", "Please try again in a moment."];
    return (
      <>
        <StatusLook site={site} v2={v2} />
        <StatusPage title={title} body={body} v2={v2} />
      </>
    );
  }

  const { home, women, back, published } = result;
  // Mission Control's Season part opens the draft in either look, whatever its dates say, or plays midnight.
  const { season, women: hers } = result.site;
  const site = { ...result.site, season: previewSeason(season, look), women: said === "women" && hers.state === "off" ? { ...hers, state: "team" as const } : hers };
  let sections = home;
  if (sections.length === 0) {
    // Same as the store's home page: no sections yet means the old home, built from the old home fields.
    const [first] = await loadProducts();
    sections = legacyHomeSections(site.home, first?.image ? first.slug : undefined, site.brand.name);
  }
  const v2 = localDesign(site.design) !== "current";
  const side = askedSide(said, site.women.state);
  if (v2 && side === "women") sections = women.length > 0 ? women : herFirstSections(site);
  return (
    <>
      <PreviewBar back={back} published={published} />
      {/* A draft preview is never counted as a visit. */}
      <SiteFrame site={site} counted={false} v2={v2}>
        {v2 ? <V2Home site={site} sections={sections} page="" side={side} /> : <SectionList sections={sections} page="" notify={site.notify} />}
      </SiteFrame>
    </>
  );
}
