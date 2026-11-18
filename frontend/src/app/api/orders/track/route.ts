import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const trackSchema = z.object({ number: z.string().min(1).max(20), email: z.string().min(3).max(320) }).strict();

/** Track your order: the number and the email it was placed with. No address comes back, only where it is. */
export async function POST(request: NextRequest) {
  const body = await readBody(request, trackSchema);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("POST", "/v1/orders/track", body));
}
