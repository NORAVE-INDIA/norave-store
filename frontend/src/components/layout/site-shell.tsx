import { JsonLd } from "@/components/shared/json-ld";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { loadSignInOn } from "@/lib/api/account-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { homeJsonLd } from "@/lib/seo/json-ld";
import { herMenu } from "@/lib/side/her-menu";

import { RetryButton } from "./retry-button";
import { SiteFrame } from "./site-frame";
import { StatusLook, StatusPage } from "./status-page";

/** Loads the site, shows the unpublished, unavailable and closed store messages, or else the page in its frame (v2: the new store's). */
export async function SiteShell({ children, v2 = false }: { children: React.ReactNode; v2?: boolean }) {
  const result = await loadSite();

  if (result.state === "unpublished") {
    return (
      <>
        <StatusLook site={null} v2={v2} />
        <StatusPage
          eyebrow="Opening soon"
          title="We are getting everything ready."
          body="The store opens here soon. Please check back shortly."
          v2={v2}
        />
      </>
    );
  }
  if (result.state === "unavailable") {
    return (
      <>
        <StatusLook site={null} v2={v2} />
        <StatusPage
          title="The store is taking a short pause."
          body="We could not load the store just now. Please try again in a moment."
          action={<RetryButton />}
          reference={result.requestId}
          v2={v2}
        />
      </>
    );
  }

  const { site } = result;
  if (site.mode.state === "coming_soon" || site.mode.state === "maintenance") {
    // Closed from Mission Control: every address shows only the owner's message (the layout adds noindex), always in
    // the new store's look, round theme button included, since nothing of today's store shows behind it (owner, 9 Dec 2026).
    return (
      <>
        {/* Opening soon: the page never reaches the home's own data, so the brand's is drawn here (R1); the home stays listable (closedHomeRobots). */}
        {site.mode.state === "coming_soon" ? <JsonLd data={homeJsonLd(site, env.NEXT_PUBLIC_SITE_URL)} /> : null}
        <StatusLook site={site} v2 />
        <StatusPage
          eyebrow={site.mode.state === "coming_soon" ? "Opening soon" : "Back shortly"}
          title={site.mode.title.trim() ? <MarkdownLine text={site.mode.title} /> : site.brand.name}
          body={site.mode.body.trim() ? <Markdown text={site.mode.body} /> : null}
          v2
        />
      </>
    );
  }
  const women = v2 && site.women.state !== "off" ? { ...site.women, nav: await herMenu(site.women.nav) } : site.women;
  return (
    <SiteFrame site={{ ...site, women }} signInOn={await loadSignInOn()} v2={v2}>
      {children}
    </SiteFrame>
  );
}
