import { type NextRequest, NextResponse } from "next/server";

import { ApiError } from "@/lib/api/client";
import { PAGE_SIZE, paramsOf, queryString, readQuery } from "@/lib/api/collection-query";
import { getCollection } from "@/lib/api/collections";
import { shopperHeaders } from "@/lib/origin-lock";

const NO_STORE = { "cache-control": "no-store" };

/** The next cards of a collection page, for the browser as the shopper scrolls. Same picks as the page address. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const search = request.nextUrl.searchParams;
  const query = queryString(readQuery(paramsOf(search)), { cursor: search.get("cursor") ?? "", limit: PAGE_SIZE });
  try {
    const page = await getCollection(slug, query, shopperHeaders(request.headers));
    if (!page) {
      return NextResponse.json({ error: { code: "NOT_FOUND", message: "This collection is not on the store." } }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ products: page.products, next_cursor: page.next_cursor, total: page.total }, { headers: NO_STORE });
  } catch (e) {
    const status = e instanceof ApiError && e.status >= 400 && e.status < 600 ? e.status : 503;
    const code = e instanceof ApiError ? e.code : "UNREACHABLE";
    return NextResponse.json({ error: { code, message: "The next pieces could not load." } }, { status, headers: NO_STORE });
  }
}
