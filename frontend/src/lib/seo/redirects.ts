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

/** Where an address now leads, or null. An entry that would lead back to the same address is ignored. */
export function findRedirect(pathname: string, redirects: readonly Redirect[]): string | null {
  const key = redirectKey(pathname);
  if (key === "/") return null;
  const hit = redirects.find((r) => r.from === key);
  if (!hit) return null;
  if (hit.to.startsWith("/") && redirectKey(hit.to.split(/[?#]/)[0]) === key) return null;
  return hit.to;
}
