import { type NextRequest, NextResponse } from "next/server";

import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOT_FOUND = () => new NextResponse(null, { status: 404 });

/**
 * A picture of a shown review (a buyer's photo or the writer's own photo), passed through from the store API at
 * `/v1/reviews/{id}/{rest}`. Only the given picture kinds pass; anything else is not found or not answering.
 */
export async function passReviewImage(request: NextRequest, id: string, rest: string, kinds: readonly string[]) {
  if (!UUID.test(id)) return NOT_FOUND();
  let res: Response;
  try {
    res = await fetch(new URL(`/v1/reviews/${id}/${rest}`, env.API_URL_INTERNAL), {
      headers: { ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers) },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return new NextResponse(null, { status: 503, headers: { "cache-control": "no-store" } });
  }
  const kind = res.headers.get("content-type") ?? "";
  if (!res.ok || !kinds.includes(kind) || !res.body) {
    return new NextResponse(null, { status: res.status === 404 ? 404 : 503, headers: { "cache-control": "no-store" } });
  }
  return new NextResponse(res.body, {
    headers: { "content-type": kind, "cache-control": "public, max-age=60", "x-content-type-options": "nosniff" },
  });
}

export { NOT_FOUND };
