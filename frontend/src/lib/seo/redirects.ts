/**
 * Redirects published in Mission Control: an old store address sends shoppers and search engines on to a new one
 * with a permanent redirect (proxy.ts), so a renamed product never leaves a dead link.
 */

export type Redirect = { from: string; to: string };

/** An address as Mission Control saves an old address: lower case, single slashes, no trailing slash. */
export function redirectKey(pathname: string): string {
  const v = pathname.toLowerCase().replace(/\/{2,}/g, "/");
  return v.length > 1 ? v.replace(/\/+$/, "") : v;
}

/**
 * A target the store may send people to: a path on this store or an https address, never another host by "//".
 * Control characters are refused: a browser drops a tab or new line, so "/\t/evil.example" would become
 * "//evil.example", another site. A space is kept as %20, so it stays on the store.
 */
export function safeTarget(to: string): boolean {
  if (/[\u0000-\u001f\u007f]/.test(to)) return false;
  return (to.startsWith("/") && !to.startsWith("//") && !to.includes("\\")) || to.startsWith("https://");
}

const MAX_HOPS = 5;

/**
 * Where an address finally leads, or null. A chain (a to b, b to c) is followed so the shopper is sent once; a
 * loop, an unsafe target or a chain that never ends sends nobody anywhere.
 */
export function findRedirect(pathname: string, redirects: readonly Redirect[]): string | null {
  let key = redirectKey(pathname);
  if (key === "/") return null;
  const seen = new Set([key]);
  let to: string | null = null;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const hit = redirects.find((r) => r.from === key);
    if (!hit) return to;
    if (!safeTarget(hit.to)) return null;
    to = hit.to;
    if (!to.startsWith("/")) return to;
    key = redirectKey(to.split(/[?#]/)[0]);
    if (seen.has(key)) return null;
    seen.add(key);
  }
  return null;
}
