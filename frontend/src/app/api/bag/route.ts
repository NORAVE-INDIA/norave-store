import type { NextRequest } from "next/server";
import { z } from "zod";

import { LINE_ID, MAX_QUANTITY } from "@/lib/api/bag";
import { bagFail, callBag } from "@/lib/bag-server";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

const addSchema = z.object({ variant: z.string().regex(LINE_ID), quantity: z.number().int().min(1).max(MAX_QUANTITY) });

/** The shopper's bag, rechecked against today's prices and stock. Nothing to read without a bag cookie. */
export async function GET(request: NextRequest) {
  return callBag(request, "GET", "/v1/bag");
}

/** Adds a size to the bag. Only this site's own pages may: a form or a script from another site is refused. */
export async function POST(request: NextRequest) {
  if (!isSameSite(request.headers) || !isJson(request.headers)) return bagFail(403, "FORBIDDEN", "That cannot be done from here.");
  const raw = await readLimited(request, 500);
  if (raw === null) return bagFail(413, "BODY_TOO_LARGE", "That is too much to send.");
  let parsed: z.infer<typeof addSchema>;
  try {
    const r = addSchema.safeParse(JSON.parse(raw));
    if (!r.success) return bagFail(400, "BAD_REQUEST", "Something in that was not right.");
    parsed = r.data;
  } catch {
    return bagFail(400, "BAD_REQUEST", "Something in that was not right.");
  }
  return callBag(request, "POST", "/v1/bag/lines", parsed);
}
