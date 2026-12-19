import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";
import { MAX_REVIEW_PHOTOS, ORDER_NUMBER, REVIEW_LETTERS, orderPageSchema } from "@/lib/api/checkout";

// The largest review photo as the page sends it (REVIEW_PHOTO_BYTES of JPEG, base64 is a third longer).
const PHOTO = z.string().min(100).max(184_320);

// Write or change a piece's review, or remove it. The store API checks it all again (letters after tidying spaces).
const body = z.union([
  z
    .object({
      variant_id: z.string().uuid(),
      stars: z.number().int().min(1).max(5),
      body: z.string().min(1).max(REVIEW_LETTERS.max * 4),
      photos: z.array(PHOTO).max(MAX_REVIEW_PHOTOS),
      keep_photos: z.boolean(),
      // How a piece with sizes fitted (U5); the store API refuses it for a piece without sizes.
      fit: z.enum(["", "small", "true", "large"]).optional(),
    })
    .strict(),
  z.object({ variant_id: z.string().uuid(), remove: z.literal(true) }).strict(),
]);

/**
 * Reviews (Phase 8) on the shopper's own delivered order: write or change the review of a piece they kept, with up to
 * three photos, or remove it. Only the signed in owner's order is found (the store API checks), and the answer is the
 * order as it is now.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  const { number: raw } = await params;
  let number = "";
  try {
    number = decodeURIComponent(raw).toUpperCase();
  } catch {
    // A broken address is no order of ours.
  }
  if (!ORDER_NUMBER.test(number)) return fail(404, "NOT_FOUND", "We could not find that order.");
  const sent = await readBody(request, body, 1_000_000);
  if (sent instanceof NextResponse) return sent;
  const path = `/v1/orders/${number}/reviews/${sent.variant_id}`;
  const res =
    "remove" in sent
      ? await callAccount("DELETE", path)
      : await callAccount("PUT", path, { stars: sent.stars, body: sent.body, photos: sent.photos, keep_photos: sent.keep_photos, fit: sent.fit ?? "" });
  if (!res.ok) return fail(res.status, res.code, res.message);
  const order = orderPageSchema.safeParse(res.body);
  if (!order.success) return fail(502, "BAD_ANSWER", "Your order could not be read just now. Please try again.");
  return NextResponse.json(order.data, { headers: NO_STORE });
}
