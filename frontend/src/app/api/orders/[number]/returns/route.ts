import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";
import { MAX_RETURN_PHOTOS, ORDER_NUMBER, RETURN_REASONS, orderPageSchema } from "@/lib/api/checkout";

// The largest photo as the page sends it (the store API keeps up to 180 KB of JPEG, base64 is a third longer).
const PHOTO = z.string().min(100).max(245_760);

// A new request names its pieces and photos; calling one off names the request. The store API checks both again.
const body = z.union([
  z
    .object({
      lines: z
        .array(
          z
            .object({
              variant_id: z.string().uuid(),
              quantity: z.number().int().min(1).max(10),
              reason: z.enum(RETURN_REASONS),
              new_variant_id: z.string().uuid().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(10),
      photos: z.array(PHOTO).max(MAX_RETURN_PHOTOS),
    })
    .strict(),
  z.object({ call_off: z.string().regex(/^R-[0-9]{1,9}$/i) }).strict(),
]);

/**
 * Return or exchange (5b1) on the shopper's own delivered order: ask, with up to four photos, or call a request off.
 * Only the signed in owner's order is found (the store API checks), and the answer is the order as it is now.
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
  const sent = await readBody(request, body, 1_040_000);
  if (sent instanceof NextResponse) return sent;
  const res =
    "call_off" in sent
      ? await callAccount("POST", `/v1/orders/${number}/returns/${sent.call_off.toUpperCase()}/call-off`, {})
      : await callAccount("POST", `/v1/orders/${number}/returns`, sent);
  if (!res.ok) return fail(res.status, res.code, res.message);
  const order = orderPageSchema.safeParse(res.body);
  if (!order.success) return fail(502, "BAD_ANSWER", "Your order could not be read just now. Please try again.");
  return NextResponse.json(order.data, { headers: NO_STORE });
}
