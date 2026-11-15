import { type NextRequest, NextResponse } from "next/server";

import { getBatch } from "@/lib/api/batch-load";
import { ApiError } from "@/lib/api/client";
import { shopperHeaders } from "@/lib/origin-lock";

const NO_STORE = { "cache-control": "no-store" };

/** The live batch count for the product page, read fresh every time so the number shown is the number held. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    return NextResponse.json({ batch: await getBatch(slug, shopperHeaders(request.headers)) }, { headers: NO_STORE });
  } catch (e) {
    const status = e instanceof ApiError && e.status >= 400 && e.status < 600 ? e.status : 503;
    const code = e instanceof ApiError ? e.code : "UNREACHABLE";
    return NextResponse.json({ error: { code, message: "The batch could not load." } }, { status, headers: NO_STORE });
  }
}
