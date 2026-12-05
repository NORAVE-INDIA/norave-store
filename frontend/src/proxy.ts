import { type NextRequest, NextResponse } from "next/server";

import { cleanCode, keepCode } from "@/lib/api/code";
import { env } from "@/lib/env";
import { ORIGIN_HEADER, originAllowed, originHeaders, shopperHeaders } from "@/lib/origin-lock";
import { isMissingPage, type ApiAnswer } from "@/lib/seo/missing-page";
import { findRedirect, safeTarget, type Redirect } from "@/lib/seo/redirects";
import { storeUrl } from "@/lib/store-url";

/** Where a missing page is sent. No route has this name, so Next answers its real 404 page with a 404 status. */
const MISSING_PATH = "/page-not-found";

/** Asks the store API, on behalf of the shopper whose headers are given (none for the shared redirect list). */
async function askApi(path: string, shopper: Record<string, string> = {}): Promise<ApiAnswer | null> {
  try {
    const res = await fetch(new URL(path, env.API_URL_INTERNAL), {
      headers: { Accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...shopper },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

/** The published redirects, kept for half a minute so pages are not slowed by a lookup each time. */
let redirectCache: { at: number; list: Redirect[] } | null = null;
const REDIRECT_TTL_MS = 30_000;

async function redirects(): Promise<Redirect[]> {
  if (redirectCache && Date.now() - redirectCache.at < REDIRECT_TTL_MS) return redirectCache.list;
  const res = await askApi("/v1/site");
  const raw = res?.status === 200 && res.body && typeof res.body === "object" ? (res.body as { redirects?: unknown }).redirects : null;
  // An outage keeps the last list for another half minute instead of making every page wait on the API again.
  const list = Array.isArray(raw)
    ? raw.filter((r): r is Redirect => typeof r?.from === "string" && typeof r?.to === "string" && safeTarget(r.to))
    : (redirectCache?.list ?? []);
  redirectCache = { at: Date.now(), list };
  return list;
}

/** True when the browser is loading a link ahead of a tap (Next's own prefetch, or the browser's). */
export function isPrefetch(headers: Headers): boolean {
  return headers.has("next-router-prefetch") || /prefetch/i.test(headers.get("sec-purpose") ?? headers.get("purpose") ?? "");
}

/** The draft preview. It is private and skips every public rule below (redirects, missing page lookups). */
const PREVIEW_PATH = /^\/preview(\/|$)/;

/** Headers on every preview answer: never kept, never indexed, and the link never leaks in a referrer. */
export const PREVIEW_HEADERS = {
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "no-referrer",
} as const;

/**
 * The renovation design options: plain pages in public/renovation that the partners open on staging to choose a
 * direction. Never on the live store and never indexed. Remove the folder and this rule once a direction is chosen.
 */
const DEMO_PATH = /^\/renovation(\/|$)/;
const DEMO_HOME = "/renovation/index.html";

/** Pages and files the store serves itself, never redirected. */
const OWN_PATHS = /^\/(_next|api|media)\/|\.[a-z0-9]+$/i;
/** Sign in's own pages, whose ?code= belongs to Google. */
const SIGN_IN_PATHS = /^\/auth\//;

/**
 * Origin lock: the website only answers requests that came through our
 * Cloudflare Worker, so its public run.app address cannot bypass Cloudflare.
 *
 * Redirects: an old address published in Mission Control answers a permanent redirect to where it now leads.
 *
 * Preview: /preview answers right after the origin lock, with no redirects and no missing page lookup, and with
 * headers that keep it private. Public pages never read a preview link.
 *
 * Renovation demo: /renovation answers on staging and on this computer only; the live store says page not found.
 *
 * Missing pages: a product that does not exist, or a contact page with nothing
 * published, answers a real 404 instead of a 200 (see lib/seo/missing-page.ts).
 */
export async function proxy(request: NextRequest) {
  if (!originAllowed(request.headers.get(ORIGIN_HEADER), process.env.ORIGIN_SECRET, process.env.APP_ENV)) {
    return new NextResponse("This address only answers through the NORAVÉ website.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (PREVIEW_PATH.test(request.nextUrl.pathname)) {
    const res = NextResponse.next();
    for (const [name, value] of Object.entries(PREVIEW_HEADERS)) res.headers.set(name, value);
    return res;
  }
  if (DEMO_PATH.test(request.nextUrl.pathname)) {
    if (process.env.APP_ENV === "production") return NextResponse.rewrite(new URL(MISSING_PATH, request.url));
    // The pages link to each other by file name, so the bare address moves to the overview file itself.
    if (!/\.[a-z0-9]+$/i.test(request.nextUrl.pathname)) return NextResponse.redirect(storeUrl(DEMO_HOME, request), 307);
    const res = NextResponse.next();
    res.headers.set("x-robots-tag", "noindex, nofollow");
    return res;
  }
  const read = request.method === "GET" || request.method === "HEAD";
  // A link with a redeem code (Phase 7): the code is kept for the bag and checkout, and the shopper lands on the same
  // address without it, so links with codes are never indexed or passed on in a referrer. A code that cannot be one
  // is simply dropped; whether it exists is said in the bag.
  // Sign in returns with its own ?code= (Google's), which is never a redeem code.
  if (read && !OWN_PATHS.test(request.nextUrl.pathname) && !SIGN_IN_PATHS.test(request.nextUrl.pathname) && request.nextUrl.searchParams.has("code")) {
    const text = cleanCode(request.nextUrl.searchParams.get("code") ?? "");
    const target = request.nextUrl.clone();
    target.searchParams.delete("code");
    // One leading slash only: "//elsewhere.com/?code=X" must land on this store, never on another site.
    const path = `/${target.pathname.replace(/^[/\\]+/, "")}`;
    const res = NextResponse.redirect(storeUrl(path + target.search, request), 307);
    if (text) keepCode(res.cookies, text);
    res.headers.set("cache-control", "no-store");
    res.headers.set("referrer-policy", "no-referrer");
    return res;
  }
  if (read && !OWN_PATHS.test(request.nextUrl.pathname)) {
    const to = findRedirect(request.nextUrl.pathname, await redirects());
    if (to) {
      const target = storeUrl(to, request);
      // Campaign and tracking details travel on to a page on this store.
      if (to.startsWith("/") && !target.search) target.search = request.nextUrl.search;
      return NextResponse.redirect(target, 308);
    }
  }
  // A page the shopper opens counts against their own allowance; a link the browser loads ahead of a tap counts
  // against the website server's, so a quick browse through a grid never uses up the shopper's.
  const shopper = isPrefetch(request.headers) ? {} : shopperHeaders(request.headers);
  if (read && (await isMissingPage(request.nextUrl.pathname, (path) => askApi(path, shopper)))) {
    return NextResponse.rewrite(new URL(MISSING_PATH, request.url));
  }
  return NextResponse.next();
}
