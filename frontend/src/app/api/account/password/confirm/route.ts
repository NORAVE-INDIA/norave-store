import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, fail, readBody } from "@/lib/account-route";
import { callAccount, startCode } from "@/lib/account-server";
import { shopperSchema } from "@/lib/api/account";

/**
 * Before setting a password on a browser that has not proved the inbox lately: sends a code to the account's own
 * email (never one the page names), so only the inbox owner can go on.
 */
export async function POST(request: NextRequest) {
  const body = await readBody(request, z.object({}).strict(), 100);
  if (body instanceof NextResponse) return body;
  const me = await callAccount("GET", "/v1/account/me");
  if (!me.ok) return fail(me.status, me.code, me.message);
  const parsed = shopperSchema.safeParse(me.body);
  if (!parsed.success || !parsed.data.email) return fail(503, "UNAVAILABLE", "Your account could not be reached just now. Please try again.");
  return answer(await startCode(parsed.data.email, "/account"));
}
