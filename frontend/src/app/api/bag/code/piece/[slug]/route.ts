import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";

import { codeHeaders, dropCode, REDEEM_COOKIE } from "@/lib/api/code";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

const NO_STORE = { "cache-control": "no-store" };
const SLUG = /^[a-z0-9-]{1,120}$/;
const NONE = { code: "", min_order_paise: 0, prices: {} };

/**
 * The kept redeem code's price for each size of one piece (Phase 7, step 7b2), asked by the product page from the
 * browser, so the page itself stays the same for everyone. No code kept answers nothing without asking the store.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const code = codeHeaders((await cookies()).get(REDEEM_COOKIE)?.value);
  if (Object.keys(code).length === 0 || !SLUG.test(slug)) return NextResponse.json(NONE, { headers: NO_STORE });
  try {
    const res = await fetch(new URL(`/v1/bag/code/piece/${slug}`, env.API_URL_INTERNAL), {
      headers: { accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers), ...code },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    // Anything but an answer shows the plain prices: the code still applies in the bag.
    if (!res.ok) return NextResponse.json(NONE, { headers: NO_STORE });
    const answer = (await res.json()) as { known?: unknown };
    // A kept code that is no longer a code is forgotten, so it stops counting as a wrong try.
    if (answer?.known === false) dropCode(await cookies());
    return NextResponse.json(answer, { headers: NO_STORE });
  } catch {
    return NextResponse.json(NONE, { headers: NO_STORE });
  }
}
