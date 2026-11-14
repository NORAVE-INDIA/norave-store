import { InlineScript } from "@/components/shared/inline-script";
import type { Site } from "@/lib/api/site";
import { fontCSS, fontWaitScript } from "@/lib/fonts";
import { greyCSS } from "@/lib/greys";

import { AnnouncementBar } from "./announcement-bar";
import { ShellSkeleton } from "./shell-skeleton";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** The fonts and greys picked in Mission Control, for every page. Built only from the fixed lists. */
export function siteStyleCSS(site: Site): string | null {
  return [fontCSS(site.fonts), greyCSS(site.theme.greys)].filter(Boolean).join("") || null;
}

/** Header, page and footer around an already loaded site, with the picked fonts and greys. */
export function SiteFrame({ site, children }: { site: Site; children: React.ReactNode }) {
  const fonts = siteStyleCSS(site);
  const wait = fontWaitScript(site.fonts);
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
