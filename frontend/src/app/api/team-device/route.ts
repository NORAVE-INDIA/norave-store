import { type NextRequest, NextResponse } from "next/server";

import { COOKIE, cookieBase, TEAM_LABEL, TEAM_S, TEAM_SIG } from "@/lib/analytics/ids";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

/**
 * A partner's Do not count link from Mission Control. The store API checks the link was made with the team key;
 * a good link marks this device for two years, so its visits are never counted. Either way the partner lands on
 * /team-device, which says what happened.
 */
export async function GET(request: NextRequest) {
  const label = request.nextUrl.searchParams.get("label") ?? "";
  const sig = request.nextUrl.searchParams.get("sig") ?? "";
  const done = new URL("/team-device", request.url);
  let good = false;
  if (TEAM_LABEL.test(label) && TEAM_SIG.test(sig)) {
    try {
      const res = await fetch(new URL("/v1/team-devices/check", env.API_URL_INTERNAL), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers) },
        body: JSON.stringify({ label, sig }),
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      good = res.status === 204;
    } catch {
      good = false;
    }
  }
  if (!good) done.searchParams.set("link", "bad");
  const res = NextResponse.redirect(done, 303);
  if (good) res.cookies.set(COOKIE.team, `${label}.${sig}`, { ...cookieBase(), maxAge: TEAM_S });
  res.headers.set("cache-control", "no-store");
  res.headers.set("referrer-policy", "no-referrer");
  return res;
}
