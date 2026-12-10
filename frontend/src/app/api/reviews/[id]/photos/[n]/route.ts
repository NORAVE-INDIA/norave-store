import { type NextRequest, NextResponse } from "next/server";

import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * A buyer's photo on a piece's page, passed through from the store API, which gives it only while its review is shown
 * with its photos. Anything else is not found.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  if (!UUID.test(id) || !/^[1-3]$/.test(n)) return new NextResponse(null, { status: 404 });
  let res: Response;
  try {
    res = await fetch(new URL(`/v1/reviews/${id}/photos/${n}`, env.API_URL_INTERNAL), {
      headers: { ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers) },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return new NextResponse(null, { status: 503, headers: { "cache-control": "no-store" } });
  }
  if (!res.ok || res.headers.get("content-type") !== "image/jpeg" || !res.body) {
    return new NextResponse(null, { status: res.status === 404 ? 404 : 503, headers: { "cache-control": "no-store" } });
  }
  return new NextResponse(res.body, {
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=60", "x-content-type-options": "nosniff" },
  });
}
