/**
 * The shopper's redeem code (Phase 7, step 7b2): kept in an HttpOnly cookie for 30 days, set by the code box or a
 * link with ?code=, and passed by the website's server to the bag and checkout. The page never reads the cookie; the
 * bag answer says which code applies.
 */
import { cookieBase } from "@/lib/analytics/ids";

export const REDEEM_COOKIE = "nv_redeem";
/** The readable mark beside it: the page asks for a code's prices only while the browser holds one. */
export const REDEEM_MARK = "nv_rm";
export const CODE_HEADER = "x-norave-code";
export const CODE_S = 30 * 24 * 60 * 60;
/** What a code can look like: upper case letters, digits and inner dashes, 4 to 24 long. */
export const CODE_TEXT = /^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$/;

/** A typed or linked code as the store reads it, or "" when it cannot be one. */
export function cleanCode(typed: string): string {
  const t = typed.replace(/\s+/g, "").toUpperCase();
  return CODE_TEXT.test(t) ? t : "";
}

type Jar = {
  set: (name: string, value: string, options: { path: string; sameSite: "lax"; secure: boolean; httpOnly: boolean; maxAge: number }) => unknown;
  delete: (name: string) => unknown;
};

/** Keeps a code for 30 days, with the readable mark beside it (the one place their names and life are set). */
export function keepCode(jar: Jar, text: string) {
  jar.set(REDEEM_COOKIE, text, { ...cookieBase(), maxAge: CODE_S });
  jar.set(REDEEM_MARK, "1", { ...cookieBase(false), maxAge: CODE_S });
}

/**
 * A link's code, readable for a few minutes, so the page can say once that it came with the shopper (9 Dec 2026). The
 * page reads it and forgets it at once; the code itself stays in the HttpOnly cookie above.
 */
export const ARRIVED_COOKIE = "nv_arrived";

/** Marks that a code just came with a link. */
export function markArrival(jar: Jar, text: string) {
  jar.set(ARRIVED_COOKIE, text, { ...cookieBase(false), maxAge: 300 });
}

/** The code a link just brought, "" when there is none. It stays until forgotten, so a read that is cut short (a page
 * left at once, React running an effect twice) can read it again. */
export function readArrival(): string {
  if (typeof document === "undefined") return "";
  const hit = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${ARRIVED_COOKIE}=`));
  if (!hit) return "";
  const text = decodeURIComponent(hit.slice(ARRIVED_COOKIE.length + 1));
  return CODE_TEXT.test(text) ? text : "";
}

/** Forgets the mark once its line was shown, so it is said once. */
export function forgetArrival() {
  document.cookie = `${ARRIVED_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/** Forgets the kept code and its mark. */
export function dropCode(jar: Jar) {
  jar.delete(REDEEM_COOKIE);
  jar.delete(REDEEM_MARK);
}

/** Whether this browser holds a code (its readable mark), for the page. */
export function holdsCode(): boolean {
  return typeof document !== "undefined" && document.cookie.split(";").some((c) => c.trim() === `${REDEEM_MARK}=1`);
}

/** The header that carries a kept code, when the cookie holds one. */
export function codeHeaders(kept: string | undefined): Record<string, string> {
  return kept && CODE_TEXT.test(kept) ? { [CODE_HEADER]: kept } : {};
}
