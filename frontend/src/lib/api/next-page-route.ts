import { type NextRequest, NextResponse } from "next/server";

import { ApiError } from "./client";
import { PAGE_SIZE, paramsOf, queryString, readQuery } from "./collection-query";
import type { CollectionPage } from "./collections";

const NO_STORE = { "cache-control": "no-store" };

/**
 * The next cards of a page of pieces (a collection or the shop), for the browser as the shopper scrolls, with the
 * same picks as the page address. `load` answers null when the page is not on the store.
 */
export async function nextPageResponse(request: NextRequest, load: (query: string) => Promise<CollectionPage | null>): Promise<NextResponse> {
  const search = request.nextUrl.searchParams;
  const query = queryString(readQuery(paramsOf(search)), { cursor: search.get("cursor") ?? "", limit: PAGE_SIZE });
  try {
    const page = await load(query);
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
