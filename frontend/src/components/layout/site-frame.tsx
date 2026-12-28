import { Suspense } from "react";

import { Analytics } from "@/components/analytics/analytics";
import { AppCard } from "@/features/app-card/app-card";
import { BagDrawer } from "@/features/bag/bag-drawer";
import { BagProvider } from "@/features/bag/bag-provider";
import { NoteWordsProvider } from "@/features/products/piece-note";
import { InlineScript } from "@/components/shared/inline-script";
import type { Site } from "@/lib/api/site";
import { offerScript } from "@/lib/app-card";
import { fontCSS, fontWaitScript } from "@/lib/fonts";
import { lookAt, looksOf } from "@/lib/season";
import { lightsScript } from "@/lib/season-lights";
import { sideScript } from "@/lib/side/side";
import { SideKeeper } from "@/lib/side/side-keeper";
import { eveningScript } from "@/lib/theme/theme";
import { greyCSS } from "@/lib/greys";
import { ArrivalNote } from "@/v2/frame/arrival-note";
import { Dock } from "@/v2/frame/dock";
import { V2Footer } from "@/v2/frame/footer";
import { V2Header } from "@/v2/frame/header";
import { V2ShellSkeleton } from "@/v2/frame/shell-skeleton";
import { v2CSS } from "@/v2/palette";
import { SeasonMark } from "@/v2/season/season-mark";
import { Curves } from "@/v2/women/curves";
import { Wall } from "@/v2/women/wall/wall";

import { AnnouncementBar } from "./announcement-bar";
import { BrowserBar } from "./browser-bar";
import { ShellSkeleton } from "./shell-skeleton";
import { FooterForPage } from "./footer-for-page";
import { CheckoutFooter, SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** The fonts and greys picked in Mission Control, for every page. Built only from the fixed lists. */
export function siteStyleCSS(site: Site): string | null {
  return [fontCSS(site.fonts), greyCSS(site.theme.greys)].filter(Boolean).join("") || null;
}

/**
 * Header, page and footer around an already loaded site, with the picked fonts and greys. Visits are counted and
 * the first visit's notice shown, except where `counted` is off (the private draft preview). `v2` dresses it as the
 * new store (Phase 19c): its colours and shape, its header and the phone dock.
 */
export function SiteFrame({
  site,
  children,
  counted = true,
  signInOn = false,
  v2 = false,
}: {
  site: Site;
  children: React.ReactNode;
  counted?: boolean;
  signInOn?: boolean;
  v2?: boolean;
}) {
  const fonts = siteStyleCSS(site);
  const wait = fontWaitScript(site.fonts);
  const { season } = site;
  // The women's side lives in the new store only.
  const women = v2 && site.women.state !== "off" ? site.women : null;
  return (
    <BagProvider>
      {fonts ? <style>{fonts}</style> : null}
      {v2 ? <style>{v2CSS(site.theme.accent)}</style> : null}
      {v2 ? <SeasonMark season={season} /> : null}
      {/* These run before the first paint, so neither the other side, the light store nor the lights flash by. The side
          first: the evening asks it. */}
      {women ? <InlineScript html={sideScript(women.state)} /> : null}
      {v2 && looksOf(season).length > 0 ? <InlineScript html={lightsScript} /> : null}
      {v2 && season.evening && lookAt(season, season.at) !== "off" ? <InlineScript html={eveningScript} /> : null}
      {women ? (
        <>
          <Suspense fallback={null}>
            <SideKeeper state={women.state} />
          </Suspense>
          <Wall moving={women.wall === "moving"} />
          <Curves />
        </>
      ) : null}
      <BrowserBar />
      {wait ? <InlineScript html={wait} /> : null}
      {/* Shown only while the script above waits for the picked fonts, so text never jumps from a stand in font. */}
      {wait ? (
        <div aria-hidden className="fixed inset-0 z-[70] hidden overflow-hidden bg-background [.fonts-wait_&]:visible [.fonts-wait_&]:block">
          {v2 ? <V2ShellSkeleton intro={false} accent={site.theme.accent} /> : <ShellSkeleton intro={false} />}
        </div>
      ) : null}
      <a
        href="#main"
        className="sr-only z-50 bg-background px-4 py-3 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      {site.announcement ? <AnnouncementBar announcement={site.announcement} /> : null}
      {v2 ? <V2Header site={site} signInOn={signInOn} /> : <SiteHeader site={site} signInOn={signInOn} />}
      {/* data-store: the mark v2CSS waits for, so the new colours reach only the new store's pages. */}
      <main id="main" data-store={v2 ? "v2" : undefined} className="flex flex-1 flex-col">
        {/* The words on each piece's note (store issue #2) and the pre-order promise (U6), as Mission Control wrote them. */}
        <NoteWordsProvider
          words={{ stock_low: site.frame.stock_low, stock_left: site.frame.stock_left, offer_ends: site.frame.offer_ends, preorder_promise: site.frame.preorder_promise }}
        >
          {children}
        </NoteWordsProvider>
      </main>
      <FooterForPage checkout={<CheckoutFooter note={site.footer.note} />}>
        {v2 ? <V2Footer site={site} /> : <SiteFooter site={site} />}
      </FooterForPage>
      <BagDrawer signInOn={signInOn} v2={v2} />
      {v2 ? <Dock words={site.frame} /> : null}
      {v2 ? <ArrivalNote said={site.frame.code_arrived} /> : null}
      {site.app.on && counted ? <InlineScript html={offerScript} /> : null}
      {site.app.on ? <AppCard words={site.app.words} signInOn={signInOn} v2={v2} counted={counted} /> : null}
      {counted ? (
        // Visits are counted for the day without asking (owner, 2026-11-15): nothing is sold or shared, and no
        // name, phone, email or address is ever recorded. The notice that offered to remember a device stays in
        // the code, switched off here, until a lawyer confirms whether devices may be remembered without asking.
        <Suspense fallback={null}>
          <Analytics />
        </Suspense>
      ) : null}
    </BagProvider>
  );
}
