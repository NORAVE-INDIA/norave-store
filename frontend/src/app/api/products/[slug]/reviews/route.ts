import { type NextRequest, NextResponse } from "next/server";

import { ApiError } from "@/lib/api/client";
import { getReviews } from "@/lib/api/reviews";
import { shopperHeaders } from "@/lib/origin-lock";

const KEEP = { "cache-control": "public, max-age=60" };
const NO_STORE = { "cache-control": "no-store" };

/** The next reviews of a piece, for Show more on its page. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cursor = request.nextUrl.searchParams.get("cursor") ?? "";
  try {
    const page = await getReviews(slug, cursor.slice(0, 400), shopperHeaders(request.headers));
    if (!page) return NextResponse.json({ error: { code: "PRODUCT_NOT_FOUND", message: "We could not find that product." } }, { status: 404, headers: NO_STORE });
    return NextResponse.json(page, { headers: KEEP });
  } catch (e) {
    const status = e instanceof ApiError && e.status >= 400 && e.status < 600 ? e.status : 503;
    const code = e instanceof ApiError ? e.code : "UNREACHABLE";
    return NextResponse.json({ error: { code, message: "The next reviews could not load." } }, { status, headers: NO_STORE });
  }
}
