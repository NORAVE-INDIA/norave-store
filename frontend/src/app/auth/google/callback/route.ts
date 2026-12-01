import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { callAccount, keepSession } from "@/lib/account-server";
import { FLOW_COOKIE, problemOf, TOKEN } from "@/lib/api/account";
import { storeUrl } from "@/lib/store-url";

const finishedSchema = z.object({ token: z.string().regex(TOKEN), next: z.string(), is_new: z.boolean() });

function signInPage(request: NextRequest, problem: string) {
  const u = storeUrl("/sign-in", request);
  u.searchParams.set("error", problem);
  const to = NextResponse.redirect(u, 303);
  to.headers.set("cache-control", "no-store");
  return to;
}

/**
 * Where Google sends the shopper back. The flow secret comes from this browser's own cookie (so an answer meant for
 * another browser never signs anyone in here), and the store API checks everything else. The new session goes into
 * the HttpOnly cookie, and a new account sees the welcome first.
 */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const flow = jar.get(FLOW_COOKIE)?.value ?? "";
  jar.delete({ name: FLOW_COOKIE, path: "/auth/google" });
  const q = request.nextUrl.searchParams;
  if (q.get("error")) return signInPage(request, q.get("error") === "access_denied" ? "cancelled" : "google");
  const code = q.get("code") ?? "";
  const state = q.get("state") ?? "";
  if (!TOKEN.test(flow) || !code || !state) return signInPage(request, "expired");
  const res = await callAccount("POST", "/v1/account/google/finish", {
    flow,
    code,
    state,
    agent: (request.headers.get("user-agent") ?? "").slice(0, 512),
  }, true);
  if (!res.ok) return signInPage(request, problemOf(res.code));
  const done = finishedSchema.safeParse(res.body);
  if (!done.success) return signInPage(request, "unknown");
  await keepSession(done.data.token);
  const to = storeUrl("/", request);
  if (done.data.is_new) {
    to.pathname = "/account/welcome";
    if (done.data.next !== "/") to.searchParams.set("next", done.data.next);
  } else {
    const back = storeUrl(done.data.next, request);
    to.pathname = back.pathname;
    to.search = back.search;
  }
  const out = NextResponse.redirect(to, 303);
  out.headers.set("cache-control", "no-store");
  return out;
}
