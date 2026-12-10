/**
 * Sent with every page and file (next.config.ts). No other site may frame the store (so nobody can lay a fake page
 * over the Notify me form), the browser trusts each file's stated type, links to other sites carry only the
 * store's address, and the camera, microphone and location stay off. HSTS keeps every later visit on https for a
 * year, without subdomains until the domain is set (S15a); a local run has no https.
 *
 * The script policy (opening check 2, S14b): script files only from the store and Razorpay, never from any other
 * site; the browser talks only to the store's API and Razorpay; only Razorpay may be framed (any of its addresses,
 * so a change on their side never breaks checkout). It does not stop an inline script: the store's pages are
 * prebuilt shells (Cache Components) and Next writes their data as inline scripts, which a per request nonce cannot
 * reach without turning every page into a fresh render, so inline scripts stay allowed and shop text stays escaped.
 * Photos may come from any https address (the media host differs per environment; a photo cannot run code).
 */
export function securityHeaders(production: boolean, apiURL?: string): { key: string; value: string }[] {
  const api = originOf(apiURL);
  const policy = [
    "default-src 'self'",
    ["script-src 'self' 'unsafe-inline'", !production && "'unsafe-eval'", "https://*.razorpay.com"].filter(Boolean).join(" "),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "media-src 'self' blob: https:",
    ["connect-src 'self'", api, "https://*.razorpay.com", !production && "ws:"].filter(Boolean).join(" "),
    "frame-src https://*.razorpay.com",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    // Not when the API itself is plain http (a production build tried on this computer): its calls would break.
    production && !api.startsWith("http:") && "upgrade-insecure-requests",
  ].filter(Boolean);
  const headers = [
    { key: "Content-Security-Policy", value: policy.join("; ") },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // The microphone for the store's own pages only, for search by voice (owner, 10 Dec 2026); the browser still asks
    // the shopper first, and nothing framed in may use it.
    { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
    // Another site this one opens (or that opens it) cannot reach into it; popups it opens itself, such as Razorpay's
    // payment window, still work (ZAP, 7 Dec 2026).
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ];
  if (production) headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
  return headers;
}

/** The scheme and host of an address ("https://api.norave.in/v1" gives "https://api.norave.in"), or "" when unset. */
function originOf(url: string | undefined): string {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
}
