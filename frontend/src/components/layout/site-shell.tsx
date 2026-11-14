import { InlineScript } from "@/components/shared/inline-script";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { loadSite } from "@/lib/api/site";
import { fontCSS, fontWaitScript } from "@/lib/fonts";
import { greyCSS } from "@/lib/greys";

import { AnnouncementBar } from "./announcement-bar";
import { RetryButton } from "./retry-button";
import { ShellSkeleton } from "./shell-skeleton";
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
  // The fonts and greys picked in Mission Control, for every page. Built only from the fixed lists.
  const fonts = [fontCSS(site.fonts), greyCSS(site.theme.greys)].filter(Boolean).join("") || null;
  const wait = fontWaitScript(site.fonts);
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
    <>
      {fonts ? <style>{fonts}</style> : null}
      {wait ? <InlineScript html={wait} /> : null}
      {/* Shown only while the script above waits for the picked fonts, so text never jumps from a stand in font. */}
      {wait ? (
        <div aria-hidden className="fixed inset-0 z-[70] hidden overflow-hidden bg-background [.fonts-wait_&]:visible [.fonts-wait_&]:block">
          <ShellSkeleton intro={false} />
        </div>
      ) : null}
      <a
        href="#main"
        className="sr-only z-50 bg-background px-4 py-3 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      {site.announcement ? <AnnouncementBar announcement={site.announcement} /> : null}
      <SiteHeader site={site} />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <SiteFooter site={site} />
    </>
  );
}
