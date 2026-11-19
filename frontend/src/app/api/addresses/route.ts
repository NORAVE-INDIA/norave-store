import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const text = (max: number) => z.string().max(max);
const saveSchema = z
  .object({
    id: z.string().max(36).optional(),
    full_name: text(200),
    phone: text(30),
    line1: text(300),
    line2: text(300),
    landmark: text(200),
    city: text(200),
    state_code: text(2),
    pincode: text(10),
    note: text(400),
    gstin: text(20),
    make_default: z.boolean(),
  })
  .strict();

/** Adds a delivery address, or changes one of the shopper's own. The store API checks every field and answers the book. */
export async function POST(request: NextRequest) {
  const body = await readBody(request, saveSchema, 3000);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("POST", "/v1/addresses", body));
}
