import { type NextRequest, NextResponse } from "next/server";

import { ApiError } from "@/lib/api/client";
import { productsBySlugs } from "@/lib/api/products";
import { shopperHeaders } from "@/lib/origin-lock";

/**
 * The pieces this shopper looked at lately (U3), for the browser: today's cards for the slugs kept on the device, in
 * that order. A piece no longer on the store is simply not in the answer. Kept 30 seconds like a product's own read.
 */
export async function GET(request: NextRequest) {
  const slugs = (request.nextUrl.searchParams.get("slugs") ?? "").split(",").filter(Boolean);
  try {
    const products = await productsBySlugs(slugs, shopperHeaders(request.headers));
    return NextResponse.json({ products }, { headers: { "cache-control": "public, max-age=30" } });
  } catch (e) {
    const status = e instanceof ApiError && e.status >= 400 && e.status < 600 ? e.status : 503;
    return NextResponse.json({ error: { code: "UNAVAILABLE", message: "These pieces could not load." } }, { status, headers: { "cache-control": "no-store" } });
  }
}
