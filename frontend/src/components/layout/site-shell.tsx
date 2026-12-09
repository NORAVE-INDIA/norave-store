import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { loadSignInOn } from "@/lib/api/account-load";
import { loadSite, type Site } from "@/lib/api/site";
import { v2CSS } from "@/v2/palette";

import { RetryButton } from "./retry-button";
import { SiteFrame, siteStyleCSS } from "./site-frame";
import { StatusPage } from "./status-page";

/**
 * A full page message sits outside the store's frame, so it brings the site's fonts (when the site is known) and, in the
 * new store, the new store's colours itself.
 */
export function StatusLook({ site, v2 }: { site: Site | null; v2: boolean }) {
  const fonts = site ? siteStyleCSS(site) : null;
  return (
    <>
      {fonts ? <style>{fonts}</style> : null}
      {v2 ? <style>{v2CSS(site?.theme.accent ?? "red")}</style> : null}
    </>
  );
}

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
    // Closed from Mission Control: every address shows only the owner's message (the layout adds noindex).
    return (
      <>
        <StatusLook site={site} v2={v2} />
        <StatusPage
          eyebrow={site.mode.state === "coming_soon" ? "Opening soon" : "Back shortly"}
          title={site.mode.title.trim() ? <MarkdownLine text={site.mode.title} /> : site.brand.name}
          body={site.mode.body.trim() ? <Markdown text={site.mode.body} /> : null}
          v2={v2}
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
