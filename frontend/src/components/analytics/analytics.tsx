"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { type EventProps, flush, track } from "@/lib/analytics/track";
import { HERS } from "@/lib/side/side";

/** The pages whose opening is an event of its own, read from the address. */
export function pageEvents(pathname: string, q: string): { name: string; props: EventProps }[] {
  const product = /^\/products\/([a-z0-9-]{1,120})$/.exec(pathname);
  if (product) return [{ name: "product_view", props: { slug: product[1] } }];
  const collection = /^\/collections\/([a-z0-9-]{1,120})$/.exec(pathname);
  if (collection) return [{ name: "collection_view", props: { slug: collection[1] } }];
  // Both shops are the same step of the funnel; which side it was is on the visit.
  if (pathname === "/shop" || pathname === HERS.shop) return [{ name: "shop_view", props: {} }];
  if (pathname === "/search" && q.trim()) return [{ name: "search", props: { q: q.trim().slice(0, 60) } }];
  return [];
}

/** How far down the page the shopper has scrolled, 0 to 100. */
function depthNow(): number {
  const room = document.documentElement.scrollHeight - window.innerHeight;
  if (room <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((window.scrollY / room) * 100)));
}

type Page = { path: string; since: number; depth: number; left: boolean };

function leave(p: Page) {
  track("page_leave", { ms: Math.min(3_600_000, Date.now() - p.since), depth: p.depth }, p.path);
}

/**
 * Counts what happens on the store: each page with how long it was looked at and how far down, the pages that are
 * events of their own (a product, a collection, a search), rail pieces opened and links out. Mounted once in the
 * store frame; it shows nothing.
 */
export function Analytics() {
  const pathname = usePathname();
  const params = useSearchParams();
  // Only a new search counts as a new page on /search; a size kept in a product's address does not.
  const q = pathname === "/search" ? (params.get("q") ?? "") : "";
  const page = useRef<Page | null>(null);

  useEffect(() => {
    if (page.current && !page.current.left) leave(page.current);
    // The depth starts at nothing: a page still streaming in would otherwise measure as seen in full.
    page.current = { path: pathname, since: Date.now(), depth: 0, left: false };
    track("page_view");
    for (const e of pageEvents(pathname, q)) track(e.name, e.props);
    // A page shorter than the screen is seen in full without a scroll: measured once it has laid out.
    const settle = window.setTimeout(() => {
      if (page.current?.path === pathname) page.current.depth = Math.max(page.current.depth, depthNow());
    }, 1500);
    return () => window.clearTimeout(settle);
  }, [pathname, q]);

  // How far down the page the shopper got, kept as they scroll.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (page.current) page.current.depth = Math.max(page.current.depth, depthNow());
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // Hiding the tab or leaving the store sends the time on this page at once; coming back counts it afresh.
  useEffect(() => {
    const hidden = () => {
      const p = page.current;
      if (p && !p.left) {
        leave(p);
        p.left = true;
      }
      flush(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hidden();
      else if (page.current?.left) page.current = { ...page.current, since: Date.now(), left: false };
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", hidden);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", hidden);
    };
  }, []);

  // Links out, pieces opened from a rail and categories opened from the home tiles, from one listener for the whole store.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!(a instanceof HTMLAnchorElement)) return;
      const url = new URL(a.href, location.href);
      if (!url.protocol.startsWith("http")) return;
      if (url.host !== location.host) {
        track("link_out", { host: url.host.slice(0, 60) });
        return;
      }
      const slug = /^\/products\/([a-z0-9-]{1,120})$/.exec(url.pathname)?.[1];
      if (slug && a.closest("[data-track-from='rail']")) track("rail_open", { slug });
      if (slug && a.closest("[data-track-from='recent']")) track("recent_open", { slug });
      if (slug && a.closest("[data-track-from='pairs']")) track("pair_open", { slug });
      const category = /^\/collections\/([a-z0-9-]{1,120})$/.exec(url.pathname)?.[1];
      if (category && a.closest("[data-track-from='tiles']")) track("tile_open", { slug: category });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
