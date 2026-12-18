import { NextResponse } from "next/server";

import { accountPhoto, callAccount, hasSessionCookie } from "@/lib/account-server";
import { googlePhoto, shopperSchema } from "@/lib/api/account";
import { pictureFile } from "@/lib/pictures";

// No photo is an empty answer, not an error: the picture still fails to load, so the page shows the account mark,
// but the browser does not report a missing file on every page for a shopper who simply has no photo.
const NONE = () => new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
const MAX_BYTES = 512 * 1024;

/**
 * The signed in shopper's picture, served from the store's own address: the one they chose (a NORAVÉ picture or their
 * own photo, onboarding O3), else Google's photo, which the browser never asks Google for. Kept by this browser only,
 * for a day (the address carries the sign in's mark and the picture's choice, so a new choice is a new address). No
 * picture, the initial chosen, no session, or Google not answering: an empty answer, and the page shows the initial.
 */
export async function GET(request: Request) {
  if (!(await hasSessionCookie())) return NONE();
  const me = await callAccount("GET", "/v1/account/me");
  if (!me.ok) return NONE();
  const parsed = shopperSchema.safeParse(me.body);
  if (!parsed.success) return NONE();
  // ?google=1 is Google's photo whatever was chosen, for its circle among the choices.
  const picture = new URL(request.url).searchParams.get("google") === "1" ? "" : parsed.data.profile.picture;
  const file = pictureFile(picture);
  // A relative address: behind the edge, the request's own host is not the store's public one.
  if (file) return new NextResponse(null, { status: 307, headers: { location: file, "cache-control": "private, max-age=86400" } });
  if (picture === "upload") {
    const own = await accountPhoto();
    return own ? new NextResponse(own, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" } }) : NONE();
  }
  if (picture === "initial") return NONE();
  const url = googlePhoto(parsed.data.photo);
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
