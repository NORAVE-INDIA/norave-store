import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { callAccount } from "@/lib/account-server";
import { cookieBase } from "@/lib/analytics/ids";
import { FLOW_COOKIE, FLOW_S, isGoogle, safeNext } from "@/lib/api/account";
import { APP_COOKIE } from "@/lib/app-card";
import { inAppBrowser } from "@/lib/in-app-browser";
import { storeUrl } from "@/lib/store-url";

const startSchema = z.object({ url: z.url(), flow: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

/** Back to the sign in page with a problem named, keeping where the shopper wanted to go. */
function backToSignIn(request: NextRequest, problem: string, next: string) {
  const u = storeUrl("/sign-in", request);
  if (problem) u.searchParams.set("error", problem);
  if (next !== "/") u.searchParams.set("next", next);
  return NextResponse.redirect(u, 303);
}

/**
 * Continue with Google: the store API starts a one use sign in, its secret is kept in this browser's HttpOnly cookie
 * for 10 minutes, and the shopper goes to Google. Inside an app's own browser Google refuses, so the shopper goes back
 * to the sign in page, which says how to open it in Chrome or Safari.
 */
export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  if (inAppBrowser(request.headers.get("user-agent") ?? "", request.cookies.has(APP_COOKIE.app))) return backToSignIn(request, "", next);
  const res = await callAccount("POST", "/v1/account/google/start", { next });
  if (!res.ok) return backToSignIn(request, res.code === "SIGN_IN_OFF" ? "off" : "google", next);
  const started = startSchema.safeParse(res.body);
  if (!started.success || !isGoogle(started.data.url)) return backToSignIn(request, "google", next);
  (await cookies()).set(FLOW_COOKIE, started.data.flow, { ...cookieBase(), path: "/auth/google", maxAge: FLOW_S });
  const to = NextResponse.redirect(started.data.url, 303);
  to.headers.set("cache-control", "no-store");
  return to;
}
