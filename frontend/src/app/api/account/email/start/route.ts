import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { startCode } from "@/lib/account-server";
import { safeNext } from "@/lib/api/account";

const bodySchema = z.object({ email: z.string().max(320), next: z.string().max(300).optional() }).strict();

/** Sends a sign in code to the email typed. The same answer for every email, account or not. */
export async function POST(request: NextRequest) {
  const body = await readBody(request, bodySchema);
  if (body instanceof NextResponse) return body;
  return answer(await startCode(body.email, safeNext(body.next)));
}
