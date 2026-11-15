/**
 * Sent with every page and file (next.config.ts). No other site may frame the store (so nobody can lay a fake page
 * over the Notify me form), the browser trusts each file's stated type, links to other sites carry only the
 * store's address, and the camera, microphone and location stay off. HSTS keeps every later visit on https for a
 * year, without subdomains until the domain is set (S15a); a local run has no https. A full script policy (which
 * scripts may run) needs a nonce per page and comes with the second opening check, and form-action must allow the
 * payment provider when checkout arrives (S9a).
 */
export function securityHeaders(production: boolean): { key: string; value: string }[] {
  const headers = [
    { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];
  if (production) headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
  return headers;
}
