/**
 * Cloudflare Worker in front of Cloud Run. Every visitor reaches the app
 * through here: API paths go to the API service, everything else to the
 * website. The Worker adds the origin secret (without it both services answer
 * 403) and the visitor's real address, and drops any copies a visitor sent.
 */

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

export default {
  async fetch(request, env) {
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
    if (isBlockedPath(url.pathname)) return new Response("Not found", { status: 404 });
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
        const out = new Response(res.body, res);
        out.headers.set("location", url.origin + target.pathname + target.search + target.hash);
        return out;
      }
    }
    return res;
  },
};
