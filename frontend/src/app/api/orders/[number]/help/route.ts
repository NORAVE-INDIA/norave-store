import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";
import { MAX_TICKET_WORDS, ORDER_NUMBER, TICKET_TOPICS, orderPageSchema } from "@/lib/api/checkout";

// A new ticket names what happened; an answer on a ticket names the ticket. The store API checks both again.
const body = z
  .object({
    topic: z.enum(TICKET_TOPICS).optional(),
    ticket: z.string().regex(/^T-[0-9]{1,9}$/i).optional(),
    body: z.string().min(1).max(MAX_TICKET_WORDS * 2),
  })
  .strict()
  .refine((b) => (b.topic ? !b.ticket : !!b.ticket));

/**
 * Help with this order (S10a1-3) on the shopper's own order page: open a ticket, or answer on one. Only the signed in
 * owner's order is found (the store API checks), and the answer is the order as it is now, its tickets included.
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
  const sent = await readBody(request, body, MAX_TICKET_WORDS * 8);
  if (sent instanceof NextResponse) return sent;
  const res = sent.ticket
    ? await callAccount("POST", `/v1/orders/${number}/tickets/${sent.ticket.toUpperCase()}/messages`, { body: sent.body })
    : await callAccount("POST", `/v1/orders/${number}/tickets`, { topic: sent.topic, body: sent.body });
  if (!res.ok) return fail(res.status, res.code, res.message);
  const order = orderPageSchema.safeParse(res.body);
  if (!order.success) return fail(502, "BAD_ANSWER", "Your order could not be read just now. Please try again.");
  return NextResponse.json(order.data, { headers: NO_STORE });
}
