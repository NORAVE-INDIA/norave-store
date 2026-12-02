import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";
import { CANCEL_REASONS, ORDER_NUMBER, orderPageSchema } from "@/lib/api/checkout";

// Keep sends no reason; one shape serves both so a stray field is still refused.
const body = z
  .object({ reason: z.enum([...CANCEL_REASONS, "other"]).or(z.literal("")).optional(), words: z.string().max(400).optional() })
  .strict();

/**
 * Cancel order and Keep my order on the shopper's own order page (S10a1-2). Cancel asks to cancel; the team or the
 * store after a day decides. Keep withdraws the ask. Only the signed in owner's order is found (the store API checks),
 * and the answer is the order as it is now.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ number: string; action: string }> }) {
  const { number: raw, action } = await params;
  let number = "";
  try {
    number = decodeURIComponent(raw).toUpperCase();
  } catch {
    // A broken address is no order of ours.
  }
  if (!ORDER_NUMBER.test(number) || (action !== "cancel" && action !== "keep")) return fail(404, "NOT_FOUND", "We could not find that order.");
  const sent = await readBody(request, body, 200);
  if (sent instanceof NextResponse) return sent;
  const res = await callAccount("POST", `/v1/orders/${number}/${action}`, action === "cancel" ? { reason: sent.reason ?? "", words: sent.words ?? "" } : {});
  if (!res.ok) return fail(res.status, res.code, res.message);
  const order = orderPageSchema.safeParse(res.body);
  if (!order.success) return fail(502, "BAD_ANSWER", "Your order could not be read just now. Please try again.");
  return NextResponse.json(order.data, { headers: NO_STORE });
}
