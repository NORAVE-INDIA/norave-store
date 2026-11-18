import { NextResponse } from "next/server";
import type { z } from "zod";

import type { AccountAnswer } from "@/lib/account-server";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

/** Account answers are never kept by any cache. */
export const NO_STORE = { "cache-control": "no-store" };

/** A refusal in the store API's shape, so the page reads every answer the same way. */
export function fail(status: number, code: string, message: string, fields?: Record<string, string>) {
  return NextResponse.json({ error: { code, message, ...(fields ? { fields } : {}) } }, { status, headers: NO_STORE });
}

/**
 * The body of an account change from this site's own page: same site, JSON, small, and the right shape. Anything else
 * is refused before the store API is asked.
 */
export async function readBody<T>(request: Request, schema: z.ZodType<T>, max = 1000): Promise<T | NextResponse> {
  if (!isSameSite(request.headers) || !isJson(request.headers)) return fail(403, "FORBIDDEN", "That cannot be done from here.");
  const raw = await readLimited(request, max);
  if (raw === null) return fail(413, "BODY_TOO_LARGE", "That is too much to send.");
  try {
    const r = schema.safeParse(JSON.parse(raw || "{}"));
    return r.success ? r.data : fail(400, "BAD_REQUEST", "Something in that was not right.");
  } catch {
    return fail(400, "BAD_REQUEST", "Something in that was not right.");
  }
}

/** The store API's answer passed on to the page, or its refusal. */
export function answer(res: AccountAnswer) {
  return res.ok ? NextResponse.json(res.body, { headers: NO_STORE }) : fail(res.status, res.code, res.message, res.fields);
}

/** The browser's own description, cut short: the store API turns it into a device name and never keeps it. */
export function agentOf(request: Request): string {
  return (request.headers.get("user-agent") ?? "").slice(0, 512);
}
