import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";

import { ACCOUNT_COOKIE, TOKEN } from "@/lib/api/account";
import { codeHeaders, dropCode, REDEEM_COOKIE } from "@/lib/api/code";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

const NO_STORE = { "cache-control": "no-store" };
const SLUG = /^[a-z0-9-]{1,120}$/;
const NONE = { code: "", min_order_paise: 0, prices: {} };

/**
 * The kept redeem code's price for each size of one piece (Phase 7, step 7b2), asked by the product page from the
 * browser, so the page itself stays the same for everyone. With no code kept, the store answers the best code it shows
 * by itself (G2), for this shopper when they are signed in.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const jar = await cookies();
  const code = codeHeaders(jar.get(REDEEM_COOKIE)?.value);
  const session = jar.get(ACCOUNT_COOKIE)?.value ?? "";
  if (!SLUG.test(slug)) return NextResponse.json(NONE, { headers: NO_STORE });
  try {
    const res = await fetch(new URL(`/v1/bag/code/piece/${slug}`, env.API_URL_INTERNAL), {
      headers: { accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers), ...code, ...(TOKEN.test(session) ? { "x-norave-session": session } : {}) },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    // Anything but an answer shows the plain prices: the code still applies in the bag.
    if (!res.ok) return NextResponse.json(NONE, { headers: NO_STORE });
    const answer = (await res.json()) as { known?: unknown };
    // A kept code that is no longer a code is forgotten, so it stops counting as a wrong try.
    if (Object.keys(code).length > 0 && answer?.known === false) dropCode(jar);
    return NextResponse.json(answer, { headers: NO_STORE });
  } catch {
    return NextResponse.json(NONE, { headers: NO_STORE });
  }
}
