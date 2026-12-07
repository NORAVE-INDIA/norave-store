import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { loadSignInOn } from "@/lib/api/account-load";
import { loadSite } from "@/lib/api/site";

import { RetryButton } from "./retry-button";
import { SiteFrame, siteStyleCSS } from "./site-frame";
import { StatusPage } from "./status-page";

/** Loads the site, shows the unpublished, unavailable and closed store messages, or else the page in its frame (v2: the new store's). */
export async function SiteShell({ children, v2 = false }: { children: React.ReactNode; v2?: boolean }) {
  const result = await loadSite();

  if (result.state === "unpublished") {
    return (
      <StatusPage
        eyebrow="Opening soon"
        title="We are getting everything ready."
        body="The store opens here soon. Please check back shortly."
      />
    );
  }
  if (result.state === "unavailable") {
    return (
      <StatusPage
        title="The store is taking a short pause."
        body="We could not load the store just now. Please try again in a moment."
        action={<RetryButton />}
        reference={result.requestId}
      />
    );
  }

  const { site } = result;
  const fonts = siteStyleCSS(site);
  if (site.mode.state === "coming_soon" || site.mode.state === "maintenance") {
    // Closed from Mission Control: every address shows only the owner's message (the layout adds noindex).
    return (
      <>
        {fonts ? <style>{fonts}</style> : null}
        <StatusPage
          eyebrow={site.mode.state === "coming_soon" ? "Opening soon" : "Back shortly"}
          title={site.mode.title.trim() ? <MarkdownLine text={site.mode.title} /> : site.brand.name}
          body={site.mode.body.trim() ? <Markdown text={site.mode.body} /> : null}
        />
      </>
    );
  }
  return (
    <SiteFrame site={site} signInOn={await loadSignInOn()} v2={v2}>
      {children}
    </SiteFrame>
  );
}
