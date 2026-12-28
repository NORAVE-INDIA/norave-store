import type { NextRequest } from "next/server";

import { getCollection } from "@/lib/api/collections";
import { nextPageResponse } from "@/lib/api/next-page-route";
import { shopperHeaders } from "@/lib/origin-lock";

/** The next cards of a collection page, for the browser as the shopper scrolls. Same picks as the page address. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return nextPageResponse(request, (query, side) => getCollection(slug, query, side, shopperHeaders(request.headers)));
}
