import type { NextRequest } from "next/server";

import { getShop } from "@/lib/api/collections";
import { nextPageResponse } from "@/lib/api/next-page-route";
import { shopperHeaders } from "@/lib/origin-lock";

/** The next cards of the shop page, for the browser as the shopper scrolls. Same picks as the page address. */
export async function GET(request: NextRequest) {
  return nextPageResponse(request, (query, side) => getShop(query, side, shopperHeaders(request.headers)));
}
