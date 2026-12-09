import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { ApiError, apiGet } from "@/lib/api/client";
import { shopperHeaders } from "@/lib/origin-lock";

// The API answers 204 with no body when it cannot ask the couriers, which reads as null here.
const toSchema = z.object({ reaches: z.boolean(), arrive_by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).nullable();

/** The day a piece ready to ship reaches one pin code (5a4). 204 when the store cannot say, so the page keeps its general days. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ pin: string }> }) {
  const { pin } = await params;
  if (!/^[1-9][0-9]{5}$/.test(pin)) return NextResponse.json({ error: { code: "NOT_FOUND", message: "" } }, { status: 404 });
  try {
    const to = await apiGet(`/v1/delivery/${pin}`, toSchema, shopperHeaders(request.headers));
    if (!to) return new NextResponse(null, { status: 204 });
    return NextResponse.json(to, { headers: { "cache-control": "private, max-age=300" } });
  } catch (e) {
    const status = e instanceof ApiError && e.status === 429 ? 429 : 503;
    return NextResponse.json({ error: { code: "UNAVAILABLE", message: "" } }, { status });
  }
}
