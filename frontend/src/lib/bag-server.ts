import { cookies, headers } from "next/headers";
import { connection, type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { COOKIE, cookieBase, VISIT_ID } from "@/lib/analytics/ids";
import { ACCOUNT_COOKIE, TOKEN } from "@/lib/api/account";
import { BAG_COOKIE, BAG_KEY, BAG_MARK, BAG_S } from "@/lib/api/bag";
import { codeHeaders, dropCode, REDEEM_COOKIE } from "@/lib/api/code";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

const NO_STORE = { "cache-control": "no-store" };
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

type Jar = Awaited<ReturnType<typeof cookies>>;

/** Keeps the readable bag mark, so the page reads the bag (the one place its name and life are set). */
export function keepBagMark(jar: Jar) {
  jar.set(BAG_MARK, "1", { ...cookieBase(false), maxAge: BAG_S });
}

/** What every bag call to the store carries: who sent it, the shopper's network, and the guest key and session. */
function bagHeaders(from: Headers, key: string, session: string, code?: string): Record<string, string> {
  return {
    accept: "application/json",
    ...originHeaders(env.ORIGIN_SECRET),
    ...shopperHeaders(from),
    ...(BAG_KEY.test(key) ? { "x-norave-bag-key": key } : {}),
    ...(TOKEN.test(session) ? { "x-norave-session": session } : {}),
    // The kept redeem code, so the bag shows its saving (Phase 7).
    ...codeHeaders(code),
  };
}

/**
 * Before a page reads the signed in shopper's bag on the server (checkout), a guest bag still on this device joins the
 * account, exactly as a bag read does. Without it, checkout right after signing in finds the account's bag empty.
 * A page cannot set cookies, so the guest key stays until the header's bag read drops it a moment later; the store
 * finds that bag already joined and leaves it be. mergeFull says the account's bag was full and some guest pieces
 * were left out, so the page can say so, once (the header's read will not: the guest bag is gone by then, as in the
 * drawer). failed says a guest bag was there but could not join, so the page must not show the account's bag as all
 * there is.
 */
export async function joinGuestBag(): Promise<{ mergeFull: boolean; failed: boolean }> {
  const jar = await cookies();
  const key = jar.get(BAG_COOKIE)?.value ?? "";
  const session = jar.get(ACCOUNT_COOKIE)?.value ?? "";
  if (!BAG_KEY.test(key) || !TOKEN.test(session)) return { mergeFull: false, failed: false };
  await connection(); // a live call, as in callAccount
  try {
    const res = await fetch(new URL("/v1/bag", env.API_URL_INTERNAL), {
      headers: bagHeaders(await headers(), key, session),
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { merge_full?: unknown } | null;
    // A session that has ended (401) is not a failed join: checkout's own read sends the shopper to sign in again.
    return { mergeFull: res.ok && json?.merge_full === true, failed: !res.ok && res.status !== 401 };
  } catch {
    return { mergeFull: false, failed: true };
  }
}

/** A plain refusal in the store's error envelope. */
export function bagFail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

/**
 * Passes one bag request to the store API on the shopper's behalf: the bag key and the session from their HttpOnly
 * cookies (never from the page), the visit for the event, and the shopper's address for the rate limit. A new guest
 * bag's key comes back once and is kept in the cookie for 30 days; the page never sees it. Signed in, the bag is the
 * account's: the API joins any guest bag on this device to it, and the guest key is dropped here.
 */
export async function callBag(
  request: NextRequest,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
  /** Leaves the kept redeem code out (the shopper just took it away). */
  withoutCode = false,
) {
  const jar = await cookies();
  const key = jar.get(BAG_COOKIE)?.value ?? "";
  const session = jar.get(ACCOUNT_COOKIE)?.value ?? "";
  const visit = jar.get(COOKIE.visit)?.value ?? "";
  let res: Response;
  try {
    res = await fetch(new URL(path, env.API_URL_INTERNAL), {
      method,
      headers: { ...bagHeaders(request.headers, key, session, withoutCode ? undefined : jar.get(REDEEM_COOKIE)?.value), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify({ ...body, visit: VISIT_ID.test(visit) ? visit : "" }) : undefined,
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return bagFail(503, "UNAVAILABLE", "Your bag could not be reached just now. Please try again.");
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = errorSchema.safeParse(json);
    // A 429 with its own reason (too many codes today) says it; only the plain speed limit gets the general line.
    if (res.status === 429 && (!err.success || err.data.error.code === "RATE_LIMITED")) return bagFail(429, "RATE_LIMITED", "Too many changes. Please wait a moment.");
    return err.success ? bagFail(res.status, err.data.error.code, err.data.error.message) : bagFail(503, "UNAVAILABLE", "Your bag could not be reached just now. Please try again.");
  }
  const { key: made, account, ...bag } = (json ?? {}) as { key?: unknown; account?: unknown } & Record<string, unknown>;
  // A kept code that is no longer a code (switched off, or never one): forgotten, so it stops counting as a wrong try.
  if (!withoutCode && jar.get(REDEEM_COOKIE) && typeof bag.code_tried === "string" && bag.code_tried !== "" && bag.code_keep !== true) dropCode(jar);
  if (account === true) {
    // The account's bag: the guest key is no longer needed, and the mark keeps the page reading the bag.
    jar.delete(BAG_COOKIE);
    keepBagMark(jar);
    return NextResponse.json(bag, { headers: NO_STORE });
  }
  const kept = typeof made === "string" && BAG_KEY.test(made) ? made : method !== "GET" && BAG_KEY.test(key) ? key : "";
  // A change keeps the bag 30 more days on the server; the cookie and the page's mark follow.
  if (kept) {
    jar.set(BAG_COOKIE, kept, { ...cookieBase(), maxAge: BAG_S });
    keepBagMark(jar);
  }
  return NextResponse.json(bag, { headers: NO_STORE });
}
