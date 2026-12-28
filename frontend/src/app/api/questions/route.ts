import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";
import { HONEYPOT } from "@/lib/analytics/ids-people";
import { MAX_TICKET_WORDS } from "@/lib/api/checkout";

const body = z
  .object({ name: z.string().max(400), email: z.string().max(300), body: z.string().max(MAX_TICKET_WORDS * 2), [HONEYPOT]: z.string().max(300).default("") })
  .strict();

/** A question from the contact page, from anyone: no order and no account needed. The store API checks each field. */
export async function POST(request: NextRequest) {
  const sent = await readBody(request, body, MAX_TICKET_WORDS * 8);
  if (sent instanceof NextResponse) return sent;
  return answer(await callAccount("POST", "/v1/questions", sent));
}
