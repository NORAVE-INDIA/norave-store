/**
 * The store's own counting cookies and the numbers inside them. None holds a name, phone, email or internet address.
 * Set only by the store's own routes (app/api/events, consent, team-device).
 */
export const COOKIE = {
  /** The answer to the notice: "all" (remember this device) or "day" (count today only). The page reads it. */
  choice: "nv_c",
  /** The visitor number, only after Allow. One year. */
  visitor: "nv_v",
  /** Today's number, never joined to another day. It ends at midnight IST. */
  day: "nv_d",
  /** The visit, renewed with every batch; it ends after 30 minutes with nothing done. */
  visit: "nv_s",
  /** A team device marked from Mission Control: its visits are never counted. */
  team: "nv_t",
} as const;

export const YEAR_S = 365 * 24 * 60 * 60;
export const VISIT_S = 30 * 60;
export const TEAM_S = 2 * YEAR_S;

export const VISITOR_ID = /^[A-Za-z0-9_-]{16,64}$/;
export const VISIT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TEAM_LABEL = /^[A-Za-z0-9 _-]{1,40}$/;
export const TEAM_SIG = /^[A-Za-z0-9_-]{20,100}$/;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in IST, like 2026-11-15. */
export function istDate(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Seconds from now to the next midnight in IST, at least one. */
export function secondsToIstMidnight(now: Date = new Date()): number {
  const ist = now.getTime() + IST_OFFSET_MS;
  const next = (Math.floor(ist / DAY_MS) + 1) * DAY_MS;
  return Math.max(1, Math.ceil((next - ist) / 1000));
}

/** A random number written in letters, digits, - and _ (the bytes of randomness in base64url, no padding). */
export function randomId(bytes = 18): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return btoa(String.fromCharCode(...buf))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Today's number: the IST date, a dot, then a random part. */
export function newDayId(now: Date = new Date()): string {
  return `${istDate(now)}.${randomId(12)}`;
}

/** A day number from an earlier day is no longer good: everyone starts each new day afresh. */
export function dayIdIsToday(id: string | undefined, now: Date = new Date()): id is string {
  return !!id && /^\d{4}-\d{2}-\d{2}\.[A-Za-z0-9_-]{16,}$/.test(id) && id.startsWith(`${istDate(now)}.`);
}

/** The cookie settings every counting cookie shares. */
export function cookieBase(httpOnly = true) {
  return { path: "/", sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", httpOnly };
}
