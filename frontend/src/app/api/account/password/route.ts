import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const bodySchema = z.object({ password: z.string().max(600) }).strict();

/**
 * Sets or changes the signed in shopper's password. The store API asks for a fresh code first unless this browser
 * proved the inbox in the last 15 minutes, and signs every other device out.
 */
export async function POST(request: NextRequest) {
  const body = await readBody(request, bodySchema, 4000);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("POST", "/v1/account/password", body, true));
}
