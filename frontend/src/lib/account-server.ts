import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { z } from "zod";

import { COOKIE, cookieBase, randomId, VISIT_ID, VISITOR_ID, YEAR_S } from "@/lib/analytics/ids";
import { PEOPLE_COOKIE } from "@/lib/analytics/ids-people";
import { codeHeaders, REDEEM_COOKIE } from "@/lib/api/code";
import { ACCOUNT_COOKIE, ACCOUNT_MARK, ACCOUNT_S, CODE_COOKIE, CODE_COOKIE_PATH, FLOW_S, TOKEN } from "@/lib/api/account";
import { BAG_COOKIE, BAG_MARK } from "@/lib/api/bag";
import { joinGuestBag, keepBagMark } from "@/lib/bag-server";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional() }) });

/** An answer from the store API's account routes: what came back, or its refusal code and plain words. */
export type AccountAnswer = { ok: true; status: number; body: unknown } | { ok: false; status: number; code: string; message: string; fields?: Record<string, string> };

const UNREACHABLE: AccountAnswer = { ok: false, status: 503, code: "UNAVAILABLE", message: "Your account could not be reached just now. Please try again." };

/** What every account call carries: the origin lock, the shopper's address for the limits, and the session token from the HttpOnly cookie (never from the page). */
async function accountHeaders(): Promise<Record<string, string>> {
  const jar = await cookies();
  const token = jar.get(ACCOUNT_COOKIE)?.value ?? "";
  // The shopper's redeem code goes along, so checkout prices with it (Phase 7).
  return {
    ...originHeaders(env.ORIGIN_SECRET),
    ...shopperHeaders(await headers()),
    ...(TOKEN.test(token) ? { "x-norave-session": token } : {}),
    ...codeHeaders(jar.get(REDEEM_COOKIE)?.value),
  };
}

/**
 * One account call to the store API on the shopper's behalf: the session token from the HttpOnly cookie (never from
 * the page), the shopper's address for the limits, and the visit when asked. Used by the store's own routes and server
 * pages only.
 */
export async function callAccount(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
  /** Add the visit the shopper is on, for the calls that write an event on it (finish, sign out, delete). The store API refuses it elsewhere. */
  withVisit = false,
): Promise<AccountAnswer> {
  // A live call: the page moves to request time first, or Next flags the clock read inside fetch as a prerender error.
  await connection();
  const visit = (await cookies()).get(COOKIE.visit)?.value ?? "";
  let res: Response;
  try {
    res = await fetch(new URL(path, env.API_URL_INTERNAL), {
      method,
      headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...(await accountHeaders()) },
      body: body ? JSON.stringify(withVisit ? { ...body, visit: VISIT_ID.test(visit) ? visit : "" } : body) : undefined,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    return UNREACHABLE;
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return { ok: true, status: res.status, body: json };
  const err = errorSchema.safeParse(json);
  // A 429 with its own reason (checkouts still open) says it; only the plain speed limit gets the general line.
  if (res.status === 429 && (!err.success || err.data.error.code === "RATE_LIMITED"))
    return { ok: false, status: 429, code: "RATE_LIMITED", message: "Too many tries. Please wait a moment." };
  return err.success ? { ok: false, status: res.status, code: err.data.error.code, message: err.data.error.message, fields: err.data.error.fields } : UNREACHABLE;
}

/**
 * A file from the store API's account routes on the shopper's behalf (the tax invoice), as it came; null when the
 * API could not be reached. The same session and limits as callAccount.
 */
export async function fetchAccountFile(path: string): Promise<Response | null> {
  try {
    return await fetch(new URL(path, env.API_URL_INTERNAL), {
      headers: await accountHeaders(),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

/**
 * Checkout as the store will charge it. A guest bag still on this device joins the account first, so checkout right
 * after signing in shows the pieces added as a guest (the order matters: read first and the bag looks empty).
 * mergeFull says some guest pieces did not fit (said once, on this read). When the guest bag could not join, checkout
 * is not read at all: it would show the account's bag as all there is, or nothing, so the page offers a retry.
 */
export async function readCheckout(): Promise<{ res: AccountAnswer; mergeFull: boolean }> {
  const { mergeFull, failed } = await joinGuestBag();
  if (failed) return { res: UNREACHABLE, mergeFull: false };
  // The visit goes along so the store writes the Funnel's "opened checkout" step on it (the store checks it again).
  const visit = (await cookies()).get(COOKIE.visit)?.value ?? "";
  const path = VISIT_ID.test(visit) ? `/v1/checkout?visit=${visit}` : "/v1/checkout";
  return { res: await callAccount("GET", path), mergeFull };
}

/** Whether this browser holds a session cookie at all (the store API decides whether it still works). */
export async function hasSessionCookie(): Promise<boolean> {
  return TOKEN.test((await cookies()).get(ACCOUNT_COOKIE)?.value ?? "");
}

/**
 * Keeps a new session: the token in the HttpOnly cookie and the readable mark beside it. The bag mark is set too, so
 * the next page reads the bag: that read joins this device's bag to the account's.
 */
export async function keepSession(token: string) {
  const jar = await cookies();
  jar.set(ACCOUNT_COOKIE, token, { ...cookieBase(), maxAge: ACCOUNT_S });
  jar.set(ACCOUNT_MARK, randomId().replace(/[^a-z0-9]/gi, "").slice(0, 12).toLowerCase(), { ...cookieBase(false), maxAge: ACCOUNT_S });
  keepBagMark(jar);
}

/**
 * Forgets this browser's account after signing out or deleting it: the session cookies, the Notify me one tap
 * cookies (so nobody can join a list as the account holder) and the bag cookies (the bag stays with the account, so
 * the next person on this device starts with an empty one). A device that allowed remembering gets a new visitor
 * number, so the next person's visits are never put on the account.
 */
export async function forgetSession() {
  const jar = await cookies();
  for (const name of [ACCOUNT_COOKIE, ACCOUNT_MARK, PEOPLE_COOKIE.token, PEOPLE_COOKIE.known, BAG_COOKIE, BAG_MARK]) {
    jar.delete(name);
  }
  if (jar.get(COOKIE.choice)?.value === "all" && VISITOR_ID.test(jar.get(COOKIE.visitor)?.value ?? "")) {
    jar.set(COOKIE.visitor, randomId(), { ...cookieBase(), maxAge: YEAR_S });
  }
}

const startedSchema = z.object({ flow: z.string().regex(TOKEN) });

/**
 * Sends a sign in code to an email through the store API and keeps its secret in this browser's HttpOnly cookie,
 * sent only to the store's own code route, for 10 minutes. The answer never says whether the email has an account.
 */
export async function startCode(email: string, next: string): Promise<AccountAnswer> {
  const res = await callAccount("POST", "/v1/account/email/start", { email, next });
  if (!res.ok) return res;
  const started = startedSchema.safeParse(res.body);
  if (!started.success) return UNREACHABLE;
  (await cookies()).set(CODE_COOKIE, started.data.flow, { ...cookieBase(), path: CODE_COOKIE_PATH, maxAge: FLOW_S });
  return { ok: true, status: 200, body: { sent: true } };
}

/** The signed in shopper's own photo from the store API (onboarding O3), or null when they have none or it cannot be read. */
export async function accountPhoto(): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(new URL("/v1/account/me/photo", env.API_URL_INTERNAL), {
      headers: await accountHeaders(),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok || res.headers.get("content-type") !== "image/jpeg") return null;
    const bytes = await res.arrayBuffer();
    return bytes.byteLength > 0 ? bytes : null;
  } catch {
    return null;
  }
}
