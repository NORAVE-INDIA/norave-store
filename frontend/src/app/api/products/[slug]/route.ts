import { NextResponse } from "next/server";

import { loadProduct } from "@/lib/api/products-load";
import { loadSite } from "@/lib/api/site";
import { NOTIFY_DEFAULTS } from "@/lib/notify-defaults";

const KEEP = { "cache-control": "public, max-age=30" };

/**
 * One piece for the new store's quick sheet (Phase 19f4): the product as its page reads it (the same 30 second copy)
 * and the Notify me words, so a card can offer its sizes and button without opening the page.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [result, site] = await Promise.all([loadProduct(slug), loadSite()]);
  if (result.state === "missing") return NextResponse.json({ error: { code: "NOT_FOUND", message: "" } }, { status: 404 });
  if (result.state === "unavailable") return NextResponse.json({ error: { code: "UNAVAILABLE", message: "" } }, { status: 503 });
  return NextResponse.json({ product: result.product, notify: site.state === "ready" ? site.site.notify : NOTIFY_DEFAULTS }, { headers: KEEP });
}
