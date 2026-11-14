import { type NextRequest, NextResponse } from "next/server";

import { env } from "@/lib/env";
import { ORIGIN_HEADER, originAllowed, originHeaders } from "@/lib/origin-lock";
import { isMissingPage, type ApiAnswer } from "@/lib/seo/missing-page";
import { findRedirect, safeTarget, type Redirect } from "@/lib/seo/redirects";

/** Where a missing page is sent. No route has this name, so Next answers its real 404 page with a 404 status. */
const MISSING_PATH = "/page-not-found";

async function askApi(path: string): Promise<ApiAnswer | null> {
  try {
    const res = await fetch(new URL(path, env.API_URL_INTERNAL), {
      headers: { Accept: "application/json", ...originHeaders(env.ORIGIN_SECRET) },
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

/** Pages and files the store serves itself, never redirected. */
const OWN_PATHS = /^\/(_next|api|media)\/|\.[a-z0-9]+$/i;

/**
 * Origin lock: the website only answers requests that came through our
 * Cloudflare Worker, so its public run.app address cannot bypass Cloudflare.
 *
 * Redirects: an old address published in Mission Control answers a permanent redirect to where it now leads.
 *
 * Missing pages: a product that does not exist, or a contact page with nothing
 * published, answers a real 404 instead of a 200 (see lib/seo/missing-page.ts).
 */
export async function proxy(request: NextRequest) {
  if (!originAllowed(request.headers.get(ORIGIN_HEADER), process.env.ORIGIN_SECRET, process.env.APP_ENV)) {
    return new NextResponse("This address only answers through the NORAVE website.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const read = request.method === "GET" || request.method === "HEAD";
  if (read && !OWN_PATHS.test(request.nextUrl.pathname)) {
    const to = findRedirect(request.nextUrl.pathname, await redirects());
    if (to) {
      const target = new URL(to, request.url);
      // Campaign and tracking details travel on to a page on this store.
      if (to.startsWith("/") && !target.search) target.search = request.nextUrl.search;
      return NextResponse.redirect(target, 308);
    }
  }
  if (read && (await isMissingPage(request.nextUrl.pathname, askApi))) {
    return NextResponse.rewrite(new URL(MISSING_PATH, request.url));
  }
  return NextResponse.next();
}
