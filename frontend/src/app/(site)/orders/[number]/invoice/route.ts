import { type NextRequest, NextResponse } from "next/server";

import { fetchAccountFile } from "@/lib/account-server";
import { ORDER_NUMBER } from "@/lib/api/checkout";
import { storeUrl } from "@/lib/store-url";

/**
 * Download invoice on the shopper's own order page (13c-3): the tax invoice Mission Control printed when the order
 * was packed, passed through from the store API, which checks the order is this shopper's. Signed out goes to sign in
 * and back; anything else goes back to the order page, which says the invoice could not be downloaded.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  const number = decodeURIComponent((await params).number).toUpperCase();
  if (!ORDER_NUMBER.test(number)) return new NextResponse(null, { status: 404 });
  const res = await fetchAccountFile(`/v1/orders/${number}/invoice`);
  if (res?.ok && res.headers.get("content-type") === "application/pdf" && res.body) {
    return new NextResponse(res.body, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": res.headers.get("content-disposition") ?? "attachment",
        "cache-control": "private, no-store",
      },
    });
  }
  const order = `/orders/${number}`;
  const to = res?.status === 401 ? `/sign-in?next=${encodeURIComponent(order)}` : `${order}?invoice=0`;
  return NextResponse.redirect(storeUrl(to, request), 303);
}
