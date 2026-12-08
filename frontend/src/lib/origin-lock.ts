/**
 * Equal bytes, compared in constant time like node:crypto's timingSafeEqual. Written out because this file also
 * reaches the browser (through lib/api/client.ts), where importing node:crypto shipped a large crypto stand-in.
 */
function sameBytes(got: string, want: string): boolean {
  const a = new TextEncoder().encode(got);
  const b = new TextEncoder().encode(want);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Added by our Cloudflare Worker to every request it passes on. */
export const ORIGIN_HEADER = "x-norave-origin";

/**
 * True when a request may be served. With no secret set (local development)
 * everything is allowed, unless the app runs as staging or production, where
 * a missing secret refuses everything rather than silently opening up.
 */
export function originAllowed(got: string | null, secret: string | undefined, appEnv: string | undefined): boolean {
  if (!secret) return appEnv !== "staging" && appEnv !== "production";
  if (!got) return false;
  return sameBytes(got, secret);
}

/**
 * The proxy's word to the page behind it that this visitor sees the new store (Phase 19c), read where the page cannot
 * tell by its address (page not found). Its value is the origin secret, so a shopper cannot send it to see the new
 * store early; on this computer, with no secret, any value is local anyway.
 */
export const V2_MARK_HEADER = "x-norave-v2";
export const v2Mark = (secret: string | undefined) => secret || "local";
export const isV2Marked = (got: string | null, secret: string | undefined) => originAllowed(got, v2Mark(secret), undefined);

/** The shopper's address, set by our Cloudflare Worker on every request it passes on. */
export const CLIENT_IP_HEADER = "x-norave-client-ip";

/**
 * The shopper's address for a call made on their behalf, so the store API counts its limit per shopper. A call
 * without it (a cached page, the sitemap) counts against the website server's own, larger allowance.
 */
export function shopperHeaders(headers: Headers): Record<string, string> {
  const ip = headers.get(CLIENT_IP_HEADER) ?? headers.get("cf-connecting-ip");
  return ip ? { [CLIENT_IP_HEADER]: ip } : {};
}

/** Headers for server side calls to our own API's run.app address. */
export function originHeaders(secret: string | undefined): Record<string, string> {
  return secret ? { [ORIGIN_HEADER]: secret } : {};
}
