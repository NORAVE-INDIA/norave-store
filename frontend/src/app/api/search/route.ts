import { type NextRequest, NextResponse } from "next/server";

import { searchAll } from "@/features/search/search-all";
import { ApiError } from "@/lib/api/client";
import { cleanSearch, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { isSearchPart } from "@/lib/api/collections";
import { shopperHeaders } from "@/lib/origin-lock";
import { isSide } from "@/lib/side/side";

/** The search panel shows this many pieces, then a link to every result. */
const PANEL_LIMIT = 6;
const NO_STORE = { "cache-control": "no-store" };

/**
 * Results as the shopper types in the search panel. A search too short answers an empty list, never an error. ai=1
 * (a finished voice search) lets Groq read a long one; drop takes away the parts the shopper closed.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const q = cleanSearch(params.get("q") ?? "");
  const ai = params.get("ai") === "1";
  const drop = params.getAll("drop").filter(isSearchPart);
  const said = params.get("for");
  if (searchLength(q) < SEARCH_MIN) {
    return NextResponse.json({ query: q, products: [], collections: [], stories: [], total: 0 }, { headers: NO_STORE });
  }
  try {
    return NextResponse.json(await searchAll(q, PANEL_LIMIT, { side: isSide(said) ? said : undefined, headers: shopperHeaders(request.headers), ai, drop }), { headers: NO_STORE });
  } catch (e) {
    const status = e instanceof ApiError && e.status >= 400 && e.status < 600 ? e.status : 503;
    const code = e instanceof ApiError ? e.code : "UNREACHABLE";
    return NextResponse.json({ error: { code, message: "Search could not load." } }, { status, headers: NO_STORE });
  }
}
