import { createHash } from "node:crypto";

import { TOKEN } from "@/lib/api/account";
import type { ApiAnswer } from "@/lib/seo/missing-page";

/**
 * Onboarding (O1): an account must have a name before anything else. Pages a signed in person without a name may still
 * open: the welcome where they give it, sign in, the reading pages (privacy and terms) and the missing page.
 */
const NAME_FREE = /^\/(?:account\/welcome|sign-in|page-not-found|unsubscribe)(?:\/|$)|^\/pages\//;

/** Sign ins known to have a name. A name cannot be taken away, so a yes holds; a no is asked again each page. */
const named = new Map<string, number>();
const NAMED_TTL_MS = 10 * 60_000;
const NAMED_MAX = 5000;

export function nameFree(path: string): boolean {
  return NAME_FREE.test(path);
}

/** The key a sign in is remembered by: never the token itself, so the memory holds nothing that signs anyone in. */
function keyOf(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

/**
 * Whether this sign in's account still needs its name. Only a clear answer from the store API sends anyone to the
 * welcome: signed out, an API that cannot answer, or anything unexpected lets the page open (the API itself still
 * refuses the account's features without a name).
 */
export async function nameNeeded(token: string, ask: (path: string, headers: Record<string, string>) => Promise<ApiAnswer | null>): Promise<boolean> {
  if (!TOKEN.test(token)) return false;
  const key = keyOf(token);
  const at = named.get(key);
  if (at !== undefined && Date.now() - at < NAMED_TTL_MS) return false;
  const res = await ask("/v1/account/me", { "x-norave-session": token });
  if (res?.status !== 200 || res.body === null || typeof res.body !== "object") return false;
  if ((res.body as { needs_name?: unknown }).needs_name === true) return true;
  // shortcut: emptied when full, fine for the shoppers one website server sees in ten minutes; a timed list if it grows.
  if (named.size >= NAMED_MAX) named.clear();
  named.set(key, Date.now());
  return false;
}

/** The welcome, coming back to the page the person wanted afterwards. */
export function welcomeFor(pathAndSearch: string): string {
  return pathAndSearch === "/" ? "/account/welcome" : `/account/welcome?next=${encodeURIComponent(pathAndSearch)}`;
}

/** For tests: forget every remembered sign in. */
export function forgetNamed() {
  named.clear();
}
