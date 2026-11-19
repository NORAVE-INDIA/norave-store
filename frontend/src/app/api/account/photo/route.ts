import { NextResponse } from "next/server";

import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { googlePhoto, shopperSchema } from "@/lib/api/account";

// No photo is an empty answer, not an error: the picture still fails to load, so the page shows the account mark,
// but the browser does not report a missing file on every page for a shopper who simply has no photo.
const NONE = () => new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
const MAX_BYTES = 512 * 1024;

/**
 * The signed in shopper's Google photo, served from the store's own address so the browser never asks Google for
 * it. Kept by this browser only, for a day. No photo, no session, or Google not answering: an empty answer, and the page shows
 * the plain account mark instead.
 */
export async function GET() {
  if (!(await hasSessionCookie())) return NONE();
  const me = await callAccount("GET", "/v1/account/me");
  if (!me.ok) return NONE();
  const parsed = shopperSchema.safeParse(me.body);
  const url = parsed.success ? googlePhoto(parsed.data.photo) : null;
  if (!url) return NONE();
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store", redirect: "error" });
  } catch {
    return NONE();
  }
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type.split(";")[0].trim())) return NONE();
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return NONE();
  return new NextResponse(bytes, {
    headers: { "content-type": type, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" },
  });
}
