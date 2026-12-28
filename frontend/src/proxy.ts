import { type NextRequest, NextResponse } from "next/server";

import { COOKIE, TEAM_LABEL, TEAM_SIG } from "@/lib/analytics/ids";
import { ACCOUNT_COOKIE } from "@/lib/api/account";
import { cleanCode, keepCode, markArrival } from "@/lib/api/code";
import { env } from "@/lib/env";
import { ORIGIN_HEADER, originAllowed, originHeaders, shopperHeaders, V2_MARK_HEADER, v2Mark } from "@/lib/origin-lock";
import { isMissingPage, type ApiAnswer } from "@/lib/seo/missing-page";
import { findRedirect, safeTarget, type Redirect } from "@/lib/seo/redirects";
import { nameFree, nameNeeded, welcomeFor } from "@/lib/name-gate";
import { HERS, SIDE_KEY, TEAM_SIDE_COOKIE, underWomen, type WomenState } from "@/lib/side/side";
import { type Design, localDesign } from "@/lib/store-design";
import { storeUrl } from "@/lib/store-url";

/** Where a missing page is sent. No route has this name, so Next answers its real 404 page with a 404 status. */
const MISSING_PATH = "/page-not-found";

/** Asks the store API, on behalf of the shopper whose headers are given (none for the shared site copy). A body makes it a POST. */
async function askApi(path: string, shopper: Record<string, string> = {}, body?: object, patience = 3000): Promise<ApiAnswer | null> {
  try {
    const res = await fetch(new URL(path, env.API_URL_INTERNAL), {
      method: body ? "POST" : "GET",
      headers: { Accept: "application/json", ...(body && { "Content-Type": "application/json" }), ...originHeaders(env.ORIGIN_SECRET), ...shopper },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(patience),
      cache: "no-store",
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

/** What every page needs from the published site, kept for half a minute so pages are not slowed by a lookup each time. */
type Published = { redirects: Redirect[]; design: Design; women: WomenState };
let siteCache: { at: number; site: Published } | null = null;
const SITE_TTL_MS = 30_000;
/** With no answer yet to fall back on, a sleeping API is waited for as long as the page itself waits (lib/api/client.ts). */
const WAKING_MS = 8000;

async function published(): Promise<Published> {
  const site = await keptSite();
  // Laid over a copy, so the kept answer stays what the API said.
  return { ...site, design: localDesign(site.design) };
}

async function keptSite(): Promise<Published> {
  if (siteCache && Date.now() - siteCache.at < SITE_TTL_MS) return siteCache.site;
  const res = await askApi("/v1/site", {}, undefined, siteCache ? undefined : WAKING_MS);
  const body = res?.status === 200 && res.body && typeof res.body === "object" ? (res.body as { redirects?: unknown; design?: unknown; women?: { state?: unknown } | null }) : null;
  // An outage keeps the last answer for another half minute instead of making every page wait on the API again.
  const site: Published = body
    ? {
        redirects: Array.isArray(body.redirects)
          ? body.redirects.filter((r): r is Redirect => typeof r?.from === "string" && typeof r?.to === "string" && safeTarget(r.to))
          : [],
        // Anything else, an old site with no switch included, is today's store.
        design: body.design === "team" || body.design === "everyone" ? body.design : "current",
        women: body.women?.state === "team" || body.women?.state === "everyone" ? body.women.state : "off",
      }
    : // Never answered: the new store, which every shopper sees. Today's store here was kept for everyone for a minute.
      (siteCache?.site ?? { redirects: [], design: "everyone", women: "off" });
  siteCache = { at: Date.now(), site };
  return site;
}

/** Team marks the API has answered for (true: good, false: refused), remembered for 5 minutes. */
const teamMarks = new Map<string, { at: number; ok: boolean }>();
const TEAM_TTL_MS = 5 * 60_000;
const TEAM_MARKS_MAX = 500;

/** Whether this visitor sees the new store: Mission Control's switch is on for everyone, or for team devices and this is one. */
async function showsV2(request: NextRequest, shopper: Record<string, string>): Promise<boolean> {
  const { design } = await published();
  return design === "everyone" || (design === "team" && (await isTeamDevice(request, shopper)));
}

/** Whether this visitor may open the women's side: it lives in the new store only, open to everyone or to team devices. */
async function seesWomen(request: NextRequest, shopper: Record<string, string>): Promise<boolean> {
  const { women } = await published();
  return women !== "off" && (await showsV2(request, shopper)) && (women === "everyone" || (await isTeamDevice(request, shopper)));
}

/** A page typed in, or opened from somewhere else: not a tap inside the store. A browser that does not say is never moved. */
const fromOutside = (headers: Headers) => headers.get("sec-fetch-dest") === "document" && /^(none|cross-site)$/.test(headers.get("sec-fetch-site") ?? "");

/** A move that is only this visitor's, never kept for anyone else. The address keeps its campaign details. */
function sendTo(path: string, request: NextRequest): NextResponse {
  const res = NextResponse.redirect(storeUrl(path + request.nextUrl.search, request), 307);
  res.headers.set("cache-control", "no-store");
  return res;
}

/** Serves this address from another path, marked for the new store when `v2` (app/not-found.tsx reads the mark). */
function serve(request: NextRequest, url: URL, v2: boolean): NextResponse {
  if (!v2) return NextResponse.rewrite(url);
  const headers = new Headers(request.headers);
  headers.set(V2_MARK_HEADER, v2Mark(env.ORIGIN_SECRET));
  return NextResponse.rewrite(url, { request: { headers } });
}

/** True when this browser carries Mission Control's team mark (its Do not count link) and the API says it is good. */
async function isTeamDevice(request: NextRequest, shopper: Record<string, string>): Promise<boolean> {
  const value = request.cookies.get(COOKIE.team)?.value ?? "";
  const [label = "", sig = "", ...rest] = value.split(".");
  if (rest.length > 0 || !TEAM_LABEL.test(label) || !TEAM_SIG.test(sig)) return false;
  const known = teamMarks.get(value);
  if (known && Date.now() - known.at < TEAM_TTL_MS) return known.ok;
  const res = await askApi("/v1/team-devices/check", shopper, { label, sig });
  // Only a clear yes or no is remembered; an API that could not answer is asked again on the next page.
  if (res?.status !== 204 && res?.status !== 403) return false;
  // shortcut: emptied when full, fine for a few team devices and some made up marks; a timed list if it ever churns.
  if (teamMarks.size >= TEAM_MARKS_MAX) teamMarks.clear();
  teamMarks.set(value, { at: Date.now(), ok: res.status === 204 });
  return res.status === 204;
}

/** The new store's own screens live under /v2 and answer only through the switch, never at their own address. */
const V2 = "/v2";
function isV2Address(pathname: string): boolean {
  try {
    return /^\/v2(\/|$)/i.test(decodeURIComponent(pathname).replace(/\/+/g, "/"));
  } catch {
    return false; // a broken escape is no page of ours; Next answers it
  }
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
 *
 * Name first (onboarding O1): a signed in account with no name is sent to the welcome from every page but the few
 * it needs (lib/name-gate.ts).
 *
 * Women's side (WOMENS-STORE-PLAN.md, section 6): /women answers only while Mission Control has it open to this visitor,
 * else it leads to the front page. Someone who picked Women and comes back to the front page from outside lands on hers.
 *
 * Store design (Phase 19a): when Mission Control's switch shows the new store, to everyone or to team devices, a
 * page is served from app/(v2)/v2 under its own address. /v2 itself is page not found, so search engines and
 * shoppers never reach the new screens early.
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
  if (isV2Address(request.nextUrl.pathname)) return NextResponse.rewrite(new URL(MISSING_PATH, request.url));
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
    if (text) {
      keepCode(res.cookies, text);
      markArrival(res.cookies, text);
    }
    res.headers.set("cache-control", "no-store");
    res.headers.set("referrer-policy", "no-referrer");
    return res;
  }
  if (read && !OWN_PATHS.test(request.nextUrl.pathname)) {
    const to = findRedirect(request.nextUrl.pathname, (await published()).redirects);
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
  const path = request.nextUrl.pathname;
  if (!read) return NextResponse.next();
  // Onboarding (O1): a signed in account without a name opens only the welcome until it has one. Prefetches too, so a
  // link the browser loaded ahead cannot carry the person past it.
  const token = request.cookies.get(ACCOUNT_COOKIE)?.value ?? "";
  if (token && !OWN_PATHS.test(path) && !SIGN_IN_PATHS.test(path) && !nameFree(path) && (await nameNeeded(token, (p, h) => askApi(p, { ...shopper, ...h })))) {
    const res = NextResponse.redirect(storeUrl(welcomeFor(path + request.nextUrl.search), request), 307);
    res.headers.set("cache-control", "no-store");
    return res;
  }
  if (underWomen(path)) {
    if (!(await seesWomen(request, shopper))) return sendTo("/", request);
  } else if (path === "/" && request.cookies.get(SIDE_KEY)?.value === "women" && fromOutside(request.headers) && (await seesWomen(request, shopper))) {
    return sendTo(HERS.home, request);
  }
  const sees = async () => !OWN_PATHS.test(path) && !SIGN_IN_PATHS.test(path) && (await showsV2(request, shopper));
  // A missing page answers the real 404 page, in the new store's frame for a visitor who sees the new store.
  if (await isMissingPage(path, (p) => askApi(p, shopper))) return serve(request, new URL(MISSING_PATH, request.url), await sees());
  if (await sees()) {
    const target = request.nextUrl.clone();
    target.pathname = path === "/" ? V2 : V2 + path;
    // Marked too: an address the new store has no page for ends at the same 404 page.
    const res = serve(request, target, true);
    // While only the team sees her side, their own device is told so: the page itself is the same for everybody.
    if ((await published()).women === "team" && !request.cookies.has(TEAM_SIDE_COOKIE) && (await isTeamDevice(request, shopper))) res.cookies.set(TEAM_SIDE_COOKIE, "1", { path: "/", sameSite: "lax" });
    return res;
  }
  return NextResponse.next();
}
