/**
 * The shopper's redeem code (Phase 7, step 7b2): kept in an HttpOnly cookie for 30 days, set by the code box or a
 * link with ?code=, and passed by the website's server to the bag and checkout. The page never reads the cookie; the
 * bag answer says which code applies.
 */
export const REDEEM_COOKIE = "nv_redeem";
export const CODE_HEADER = "x-norave-code";
export const CODE_S = 30 * 24 * 60 * 60;
/** What a code can look like: upper case letters, digits and inner dashes, 4 to 24 long. */
export const CODE_TEXT = /^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$/;

/** A typed or linked code as the store reads it, or "" when it cannot be one. */
export function cleanCode(typed: string): string {
  const t = typed.replace(/\s+/g, "").toUpperCase();
  return CODE_TEXT.test(t) ? t : "";
}

/** The header that carries a kept code, when the cookie holds one. */
export function codeHeaders(kept: string | undefined): Record<string, string> {
  return kept && CODE_TEXT.test(kept) ? { [CODE_HEADER]: kept } : {};
}
