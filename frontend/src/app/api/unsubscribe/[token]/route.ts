import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";
import { UNSUB_TOKEN } from "@/lib/unsubscribe";

/**
 * The Unsubscribe button on /unsubscribe/<token>: a plain form post, so it works before the page's script loads and
 * in a mail app's own browser. The store API turns the choice off; the shopper lands back on the page, which then
 * says it is done (or, with ?failed=1, that it did not go through). A link the API does not know shows as unknown.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/unsubscribe/[token]">) {
  const { token } = await params;
  // No same site check: the page sends no referrer, so an older Safari posts with Origin "null". The token alone is
  // the key here, as it is for a mail app's one click unsubscribe straight to the API (/v1).
  if (!UNSUB_TOKEN.test(token)) return new NextResponse(null, { status: 403 });
  const page = new URL(`/unsubscribe/${token}`, request.url);
  let ok = false;
  try {
    const res = await fetch(new URL(`/v1/unsubscribe/${token}`, env.API_URL_INTERNAL), {
      method: "POST",
      headers: { accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers) },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    ok = res.ok || res.status === 404;
  } catch {
    ok = false;
  }
  if (!ok) page.searchParams.set("failed", "1");
  const res = NextResponse.redirect(page, 303);
  res.headers.set("cache-control", "no-store");
  res.headers.set("referrer-policy", "no-referrer");
  return res;
}
