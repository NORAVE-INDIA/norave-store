/**
 * Cloudflare Worker in front of Cloud Run. Every visitor reaches the app
 * through here: API paths go to the API service, everything else to the
 * website. The Worker adds the origin secret (without it both services answer
 * 403) and the visitor's real address, and drops any copies a visitor sent.
 */

import { closedPage, isClosed, passesWhileClosed } from "./closed.js";

export const ORIGIN_HEADER = "x-norave-origin";
export const CLIENT_IP_HEADER = "x-norave-client-ip";
// /hooks is Razorpay calling the API about payments; the API checks its signature, so it passes straight through.
const API_PREFIXES = ["/v1", "/hooks", "/health", "/ready"];

/** True when a path belongs to the API service. */
export function isApiPath(pathname) {
  return API_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Paths the website's own server calls straight on the API's Cloud Run address, never through here: the page's
 * routes (/api/events, /api/notify, /api/team-device) check cookies and same site rules first. Reaching them from
 * the internet would skip those rules, so the Worker answers 404 and never forwards them.
 */
const SERVER_ONLY = ["/v1/events", "/v1/notify", "/v1/team-devices/check"];
/**
 * Whole areas only the website's server may call: the bag, the account, checkout, addresses and orders (the bag key
 * and the session token travel only between the two servers).
 */
const SERVER_ONLY_AREAS = ["/v1/bag", "/v1/account", "/v1/checkout", "/v1/addresses", "/v1/orders"];

/** True for a path only the website's server may call. Written out loud (decoded, lower case, tidy slashes) so a trick spelling cannot slip past. */
export function isBlockedPath(pathname) {
  let p = pathname;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return true; // a broken escape is never a real page of ours
  }
  p = p.toLowerCase().replace(/\/+/g, "/").replace(/\/$/, "");
  return SERVER_ONLY.includes(p) || SERVER_ONLY_AREAS.some((area) => p === area || p.startsWith(`${area}/`));
}

/**
 * Edge copies of public pages (Phase 14b, owner's choice 7 Dec 2026). An Instagram rush is mostly first visits, and
 * these pages draw nothing about the visitor on the server (the bag and account load in the browser afterwards), so
 * one copy a minute answers everyone and the servers see a trickle. Only these paths, only whole page loads (never
 * Next's in page data or a prefetch), never for a signed in shopper, and a page is kept only when its answer sets no
 * cookie. Published changes show within a minute (owner accepted). Never kept: bag, account, checkout, orders,
 * tracking, search, sign in, share links and previews.
 */
export const EDGE_TTL_S = 60;
const KEPT_PAGES = [/^\/$/, /^\/women(\/(shop|lookbook|journal))?$/, /^\/shop$/, /^\/contact$/, /^\/journal$/, /^\/collections(\/[a-z0-9-]{1,120})?$/, /^\/products\/[a-z0-9-]{1,120}$/, /^\/pages\/[a-z0-9-]{1,120}$/];
// Campaign and click tags Instagram, Meta and Google add; the page is the same with or without them.
const TRACKING_PARAM = /^(utm_[a-z_]+|igsh|igshid|fbclid|gclid|gbraid|wbraid|ttclid|mc_[a-z]+)$/i;

// The website writes a page's facts in the head for these and streams them late for shoppers, so the two never share a
// copy. The same list as htmlLimitedBots in frontend/next.config.ts (a test compares them).
export const CRAWLERS =
  /Googlebot|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|pinterest\.com\/bot/i;

/** The key a public page is kept under, or null when this request must reach the servers. */
export function pageKey(request) {
  if (request.method !== "GET") return null;
  const h = request.headers;
  if (h.has("rsc") || h.has("next-router-prefetch") || h.has("next-router-state-tree") || h.has("authorization")) return null;
  if (/prefetch/i.test(h.get("sec-purpose") ?? h.get("purpose") ?? "")) return null;
  if (!(h.get("accept") ?? "").includes("text/html")) return null;
  if (CRAWLERS.test(h.get("user-agent") ?? "")) return null;
  if (sessionOf(h.get("cookie"))) return null;
  // A team device (Mission Control's Do not count mark) may be shown the new store (Phase 19a), so it always reaches
  // the website, which decides; it never gets or leaves the shoppers' copy.
  if (/(?:^|;\s*)nv_t=/.test(h.get("cookie") ?? "")) return null;
  const url = new URL(request.url);
  if (!KEPT_PAGES.some((p) => p.test(url.pathname))) return null;
  // Someone who picked the women's side and comes back from outside is sent to hers, which the website decides.
  if (url.pathname === "/" && /(?:^|;\s*)norave-side=women(?:;|$)/.test(h.get("cookie") ?? "") && /^(none|cross-site)$/.test(h.get("sec-fetch-site") ?? "")) return null;
  for (const name of [...url.searchParams.keys()]) if (TRACKING_PARAM.test(name)) url.searchParams.delete(name);
  // A redeem code link must reach the website, which keeps the code in a cookie.
  if (url.searchParams.has("_rsc") || url.searchParams.has("code")) return null;
  url.searchParams.sort();
  return new Request(url.toString(), { method: "GET" });
}

/** True when an answer may be kept for everyone: a whole page, and nothing in it set for one visitor. */
export function keepable(res) {
  return res.status === 200 && (res.headers.get("content-type") ?? "").startsWith("text/html") && !res.headers.has("set-cookie");
}

/** The headers every answer carries, the site's own files included (ZAP, 7 Dec 2026: Next's static files had none). */
export function withSafetyHeaders(res, kept) {
  const out = new Response(res.body, res);
  if (!out.headers.has("x-content-type-options")) out.headers.set("x-content-type-options", "nosniff");
  if (!out.headers.has("strict-transport-security")) out.headers.set("strict-transport-security", "max-age=63072000; includeSubDomains");
  if (kept !== undefined) {
    // The browser never keeps the page itself; only Cloudflare does, for a minute.
    out.headers.set("cache-control", "private, no-cache, no-store, max-age=0, must-revalidate");
    out.headers.set("x-norave-edge", kept);
  }
  return out;
}

export const LIVE_GATE_HEADER = "x-norave-live-gate";
const ORDER_NUMBER = /^NRV-[0-9]{1,9}$/;
const LIVE_ROOM = /^order-[0-9a-f-]{36}$/;
const TRACK_KEY = /^[A-Za-z0-9_-]{32,64}$/;

/** The shopper's session token from the account cookie, or "". */
export function sessionOf(cookie) {
  const m = /(?:^|;\s*)nv_a=([A-Za-z0-9_-]{43})(?:;|$)/.exec(cookie ?? "");
  return m ? m[1] : "";
}

/**
 * Live updates (S12g-2b): a shopper's open order page (/live?order=NRV-1001) joins that order's room, so a paid,
 * packed or shipped order moves by itself. The API answers the room only to the order's owner, checked with the
 * shopper's own session; the gate secret is added here and never taken from the visitor.
 */
async function joinOrderLive(request, env, url) {
  if (!env.LIVE || !env.LIVE_GATE) return new Response("Live updates are not set up.", { status: 404 });
  const number = (url.searchParams.get("order") ?? "").toUpperCase();
  const session = sessionOf(request.headers.get("cookie"));
  // The page the On its way email opens has no sign in: its link's own key is the proof instead (Phase 1).
  const key = url.searchParams.get("k") ?? "";
  if (!ORDER_NUMBER.test(number) || (!session && !TRACK_KEY.test(key))) return new Response("Not found", { status: 404 });
  // A link's key decides alone when there is one, so a stale or other account's session beside it never hides the
  // order. It goes in a header, not the address, so it stays out of request logs.
  const byKey = TRACK_KEY.test(key);
  let answer;
  try {
    const res = await fetch(new URL(`/v1/orders/${number}/live`, env.API_ORIGIN), {
      headers: {
        accept: "application/json",
        ...(byKey ? { "x-norave-track-key": key } : { "x-norave-session": session }),
        [ORIGIN_HEADER]: env.ORIGIN_SECRET,
        [CLIENT_IP_HEADER]: request.headers.get("cf-connecting-ip") ?? "",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status !== 200) return new Response("Not found", { status: 404 });
    answer = await res.json();
  } catch {
    return new Response("Live updates are not reachable just now.", { status: 503 });
  }
  const room = answer?.room;
  if (typeof room !== "string" || !LIVE_ROOM.test(room)) return new Response("Not found", { status: 404 });
  const headers = new Headers(request.headers);
  headers.set(LIVE_GATE_HEADER, env.LIVE_GATE);
  headers.delete("cookie");
  return env.LIVE.fetch(new Request(`https://live/connect?room=${room}`, { method: "GET", headers }));
}

export default {
  async fetch(request, env, ctx) {
    if (!env.ORIGIN_SECRET || !env.API_ORIGIN || !env.WEB_ORIGIN) {
      return new Response("This site is being set up. Please try again soon.", { status: 503 });
    }
    const url = new URL(request.url);
    // One address for the store (production only): www and plain http move to https://norave.in, so search engines
    // see one site and every visit is encrypted. 308 keeps a form's method and body; pages get the classic 301.
    if (env.CANONICAL_HOST && (url.hostname !== env.CANONICAL_HOST || url.protocol !== "https:")) {
      const target = `https://${env.CANONICAL_HOST}${url.pathname}${url.search}`;
      const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
      return new Response(null, { status, headers: { location: target } });
    }
    // Closed at the edge (closed.js): pages show Opening soon; payment messages and health checks still reach the API,
    // and the few files that need no database (robots rules, IndexNow key, icons) still reach the website.
    if (isClosed(env) && !isApiPath(url.pathname) && !passesWhileClosed(url.pathname)) return withSafetyHeaders(closedPage(request));
    if (url.pathname === "/live" && request.headers.get("upgrade") === "websocket") return joinOrderLive(request, env, url);
    if (isBlockedPath(url.pathname)) return new Response("Not found", { status: 404 });
    const key = isApiPath(url.pathname) ? null : pageKey(request);
    const edge = key && typeof caches !== "undefined" ? caches.default : null;
    if (edge) {
      const hit = await edge.match(key);
      if (hit) return withSafetyHeaders(hit, "hit");
    }
    const upstreamBase = isApiPath(url.pathname) ? env.API_ORIGIN : env.WEB_ORIGIN;
    const upstream = new URL(url.pathname + url.search, upstreamBase);

    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.set(ORIGIN_HEADER, env.ORIGIN_SECRET);
    headers.set(CLIENT_IP_HEADER, request.headers.get("cf-connecting-ip") ?? "");
    // The visitor's city and region come from Cloudflare's own lookup, never from headers the visitor sent. They are
    // percent encoded: a header takes only plain bytes, and a name like "São Paulo" would otherwise fail the page.
    for (const [name, value] of [
      ["cf-ipcity", request.cf?.city],
      ["cf-region", request.cf?.region],
    ]) {
      if (typeof value === "string" && value) headers.set(name, encodeURIComponent(value));
      else headers.delete(name);
    }
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", "https");

    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const res = await fetch(upstream, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: "manual",
    });

    // Keep redirects on this address, never the run.app one.
    const location = res.headers.get("location");
    if (location) {
      const target = new URL(location, upstream);
      if (target.origin === upstream.origin) {
        const out = withSafetyHeaders(res);
        out.headers.set("location", url.origin + target.pathname + target.search + target.hash);
        return out;
      }
    }
    if (edge && keepable(res)) {
      const copy = new Response(res.clone().body, res);
      copy.headers.set("cache-control", `public, max-age=${EDGE_TTL_S}`);
      ctx?.waitUntil(edge.put(key, copy));
      return withSafetyHeaders(res, "miss");
    }
    return withSafetyHeaders(res);
  },
};
