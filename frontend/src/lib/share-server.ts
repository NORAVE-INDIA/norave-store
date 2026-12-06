import { createHash } from "node:crypto";

import { cookies, headers } from "next/headers";
import { z } from "zod";

import type { AccountAnswer } from "@/lib/account-server";
import { cookieBase } from "@/lib/analytics/ids";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

/**
 * Share links on the store (Phase 17b), on the website's server: the link read with this browser's viewer key, the
 * code sent to an email, the link opened, time and looks noted. The keys live in HttpOnly cookies the page never reads.
 * Plan: norave-workspace/08-strategy/tech/PHASE-17-SHARE-TOOLS-PLAN.md.
 */

export const SHARE_KEY = /^[A-Za-z0-9_-]{32}$/;
const FLOW_COOKIE = "nrv_share_flow";
const FLOW_S = 15 * 60;
const VIEWER_S = 12 * 60 * 60;
const VIEWER_HEADER = "X-Norave-Share-Viewer";

/** One viewer cookie per link, named from a short hash of its key so the key itself never sits in a cookie name. */
function viewerCookie(key: string): string {
  return `nrv_share_${createHash("sha256").update(key).digest("hex").slice(0, 16)}`;
}

const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional() }) });
const UNREACHABLE: AccountAnswer = { ok: false, status: 503, code: "UNAVAILABLE", message: "The link could not be opened just now. Please try again." };

async function callShare(method: "GET" | "POST", key: string, path: string, body?: Record<string, unknown>): Promise<AccountAnswer> {
  const viewer = (await cookies()).get(viewerCookie(key))?.value ?? "";
  let res: Response;
  try {
    res = await fetch(new URL(`/v1/share/${key}${path}`, env.API_URL_INTERNAL), {
      method,
      headers: {
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
        ...originHeaders(env.ORIGIN_SECRET),
        ...shopperHeaders(await headers()),
        ...(viewer ? { [VIEWER_HEADER]: viewer } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    return UNREACHABLE;
  }
  const json: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.ok) return { ok: true, status: res.status, body: json };
  if (res.status === 429) return { ok: false, status: 429, code: "RATE_LIMITED", message: "Too many tries. Please wait a moment." };
  const err = errorSchema.safeParse(json);
  return err.success ? { ok: false, status: res.status, code: err.data.error.code, message: err.data.error.message, fields: err.data.error.fields } : UNREACHABLE;
}

export const shareViewSchema = z.object({
  kind: z.enum(["lookbook", "collection"]),
  collection_slug: z.string(),
  collection_name: z.string(),
  gate: z.boolean(),
  open: z.boolean(),
  email: z.string(),
});
export type ShareView = z.infer<typeof shareViewSchema>;

/** The link for the page: gone (ended, off, unknown), unavailable, or the link with this browser's opening. */
export async function loadShare(key: string): Promise<{ state: "gone" } | { state: "unavailable" } | { state: "ready"; share: ShareView }> {
  if (!SHARE_KEY.test(key)) return { state: "gone" };
  const res = await callShare("GET", key, "/");
  if (!res.ok) return res.status === 404 ? { state: "gone" } : { state: "unavailable" };
  const parsed = shareViewSchema.safeParse(res.body);
  return parsed.success ? { state: "ready", share: parsed.data } : { state: "unavailable" };
}

/** Sends a code to the email typed; its flow secret is kept in an HttpOnly cookie for 15 minutes. */
export async function startShareCode(key: string, email: string): Promise<AccountAnswer> {
  const res = await callShare("POST", key, "/code", { email });
  if (!res.ok) return res;
  const flow = z.object({ flow: z.string().max(200) }).safeParse(res.body);
  if (!flow.success) return UNREACHABLE;
  (await cookies()).set(FLOW_COOKIE, flow.data.flow, { ...cookieBase(), maxAge: FLOW_S });
  return { ok: true, status: 200, body: { sent: true } };
}

/** Opens the link with the code typed (or without one, for a link with no gate); the viewer key is kept for 12 hours. */
export async function openShare(key: string, code: string): Promise<AccountAnswer> {
  const jar = await cookies();
  const res = await callShare("POST", key, "/open", { flow: jar.get(FLOW_COOKIE)?.value ?? "", code });
  if (!res.ok) return res;
  const opened = z.object({ viewer: z.string().max(200) }).safeParse(res.body);
  if (!opened.success) return UNREACHABLE;
  jar.set(viewerCookie(key), opened.data.viewer, { ...cookieBase(), maxAge: VIEWER_S });
  jar.delete(FLOW_COOKIE);
  return { ok: true, status: 200, body: { open: true } };
}

/** Notes time on the page and a look seen. */
export async function shareSeen(key: string, seconds: number, look: string): Promise<AccountAnswer> {
  return callShare("POST", key, "/seen", { seconds, look });
}
