import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, fail, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const ID = z.string().min(1).max(80);

/** What each checkout step may carry. The store API checks it all again; this only keeps junk from going further. */
const bodies = {
  pay: z
    .object({
      address_id: z.string().uuid(),
      key: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
      total_paise: z.number().int().positive(),
      // A gift (U7): the note is checked again by the store API, up to 200 letters on 4 lines.
      gift: z.boolean().optional(),
      gift_note: z.string().max(1000).optional(),
    })
    .strict(),
  confirm: z.object({ razorpay_order_id: ID, razorpay_payment_id: ID, razorpay_signature: ID }).strict(),
  simulate: z.object({ provider_order_id: ID, outcome: z.enum(["paid", "failed"]) }).strict(),
} as const;

/** Pay, the payment window's return and the test window's answer, on the signed in shopper's behalf. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!Object.hasOwn(bodies, action)) return fail(404, "NOT_FOUND", "That is not here.");
  const body = await readBody(request, bodies[action as keyof typeof bodies] as z.ZodType<Record<string, unknown>>);
  if (body instanceof NextResponse) return body;
  // Pay carries the visit, so the store writes the Funnel's "started paying" step on it.
  return answer(await callAccount("POST", `/v1/checkout/${action}`, body, action === "pay"));
}
