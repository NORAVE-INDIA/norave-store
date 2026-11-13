import { loadSite } from "@/lib/api/site";
import { fontCSS } from "@/lib/fonts";

import { AnnouncementBar } from "./announcement-bar";
import { RetryButton } from "./retry-button";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { StatusPage } from "./status-page";

/** Header, page and footer, built entirely from what Mission Control published. */
export async function SiteShell({ children }: { children: React.ReactNode }) {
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
  const fonts = fontCSS(site.fonts);
  return (
    <>
      {/* The fonts picked in Mission Control, for every page. Built only from the fixed font list. */}
      {fonts ? <style>{fonts}</style> : null}
      <a
        href="#main"
        className="sr-only z-50 bg-background px-4 py-3 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      {site.announcement ? (
        <AnnouncementBar announcement={site.announcement} />
      ) : null}
      <SiteHeader site={site} />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <SiteFooter site={site} />
    </>
  );
}
