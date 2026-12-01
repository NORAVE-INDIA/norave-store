import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";

import { callAccount, forgetSession, hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_MARK, safeNext } from "@/lib/api/account";
import { storeUrl } from "@/lib/store-url";

/**
 * Where a page goes when this browser's session has ended (30 days unused, signed out on another device, or blocked):
 * the store forgets the account here, so the header stops showing it, then the shopper goes to sign in again. It
 * forgets only a session the store API says has ended, so a link from another site can never sign anyone out.
 */
export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  if (await hasSessionCookie()) {
    const me = await callAccount("GET", "/v1/account/me");
    if (me.ok) return redirect(request, next);
    if (me.status === 401) await forgetSession();
  } else {
    // No session, but the header mark may be left behind: only the mark goes, nothing else on the device changes.
    (await cookies()).delete(ACCOUNT_MARK);
  }
  const to = storeUrl("/sign-in", request);
  if (next !== "/") to.searchParams.set("next", next);
  return redirect(request, to.pathname + to.search);
}

function redirect(request: NextRequest, path: string) {
  const res = NextResponse.redirect(storeUrl(path, request), 303);
  res.headers.set("cache-control", "no-store");
  return res;
}
