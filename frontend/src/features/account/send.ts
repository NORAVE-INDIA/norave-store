import { z } from "zod";

const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional() }) });

/** What an account change from the page ended in: done, or the refusal code and the words to show. */
export type SendResult = { ok: true; body: unknown } | { ok: false; code: string; message: string; fields?: Record<string, string> };

const FAILED = "That could not be saved just now. Please try again.";

/**
 * One account call through the store's own routes (under /api/account), which hold the session. Never throws: a lost
 * connection comes back as a refusal with plain words.
 */
/** The store's own account routes the page may call. */
export type AccountPath =
  | "/api/account"
  | "/api/account/sign-out"
  | "/api/account/email/start"
  | "/api/account/email/finish"
  | "/api/account/password"
  | "/api/account/password/sign-in"
  | "/api/account/password/confirm"
  | `/api/account/lists/${string}`
  | "/api/account/sizes"
  | "/api/account/about"
  | "/api/account/picture"
  | `/api/account/saved/${string}`
  | "/api/addresses"
  | `/api/addresses/${string}`
  | `/api/checkout/${"pay" | "confirm" | "simulate"}`
  | "/api/orders/track"
  | "/api/questions"
  | `/api/share/${string}`;

export async function sendAccount(method: "POST" | "PUT" | "PATCH" | "DELETE", path: AccountPath, body: Record<string, unknown>): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    return { ok: false, code: "OFFLINE", message: "There is no connection just now. Please try again." };
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return { ok: true, body: json };
  const err = errorSchema.safeParse(json);
  // The account has no name yet (a page left open from before, another tab): the welcome comes first (onboarding O1).
  if (err.success && err.data.error.code === "NAME_NEEDED") goWelcome();
  // A 429 with its own reason (checkouts still open) says it; only the plain speed limit gets the general line.
  if (res.status === 429 && (!err.success || err.data.error.code === "RATE_LIMITED"))
    return { ok: false, code: "RATE_LIMITED", message: "Too many tries. Please wait a moment." };
  return err.success ? { ok: false, code: err.data.error.code, message: err.data.error.message, fields: err.data.error.fields } : { ok: false, code: "FAILED", message: FAILED };
}

/**
 * After the session turned out to have ended: forget it here and sign in again, coming back to this page. A full page
 * visit, because /auth/ended is a route on the server, not a page the router can show.
 */
export function goSignInAgain(next: string) {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a server route, see above
  window.location.assign(`/auth/ended?next=${encodeURIComponent(next)}`);
}

/**
 * After signing this browser out or deleting the account: a full page visit to the home page, so nothing of the
 * account stays on screen or in the page's memory (the router would keep earlier pages ready to show).
 */
export function leaveForHome() {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full reload on purpose, see above
  window.location.assign("/");
}

/**
 * After signing in: a full page visit to where the shopper was going, so the header and the bag read the new
 * session at once.
 */
export function goTo(path: string) {
  window.location.assign(path);
}

/** Out of sign in once signed in, the same full visit, but the sign in page leaves the history: Back from there would
 * only send a signed in shopper on again, so Back could never leave checkout. */
export function leaveSignIn(path: string) {
  window.location.replace(path);
}

/** To the welcome, coming back to this page once the name is given. A full page visit, so the server checks again. */
export function goWelcome() {
  const here = window.location.pathname + window.location.search;
  if (here.startsWith("/account/welcome")) return;
  window.location.assign(here === "/" ? "/account/welcome" : `/account/welcome?next=${encodeURIComponent(here)}`);
}
