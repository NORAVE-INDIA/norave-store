import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { ApiError, apiGet } from "@/lib/api/client";
import { shopperHeaders } from "@/lib/origin-lock";

const placeSchema = z.object({ pincode: z.string(), city: z.string(), state_code: z.string() });

/** Where a pin code is, for the address form to fill in the city and state. Unknown pin codes answer 404. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ pin: string }> }) {
  const { pin } = await params;
  if (!/^[1-9][0-9]{5}$/.test(pin)) return NextResponse.json({ error: { code: "NOT_FOUND", message: "" } }, { status: 404 });
  try {
    const place = await apiGet(`/v1/pincodes/${pin}`, placeSchema, shopperHeaders(request.headers));
    return NextResponse.json(place, { headers: { "cache-control": "public, max-age=86400" } });
  } catch (e) {
    const status = e instanceof ApiError && e.status >= 400 && e.status < 600 ? e.status : 503;
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "" } }, { status });
  }
}
