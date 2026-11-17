import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { agentOf, fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount, keepSession } from "@/lib/account-server";
import { safeNext, TOKEN } from "@/lib/api/account";

const bodySchema = z.object({ email: z.string().max(320), password: z.string().max(600), next: z.string().max(300).optional() }).strict();
const doneSchema = z.object({ token: z.string().regex(TOKEN) });

/** Signs in with an email and a password. A wrong password and an email with none answer the same. */
export async function POST(request: NextRequest) {
  const body = await readBody(request, bodySchema, 2000);
  if (body instanceof NextResponse) return body;
  const res = await callAccount("POST", "/v1/account/password/sign-in", { email: body.email, password: body.password, agent: agentOf(request) }, true);
  if (!res.ok) return fail(res.status, res.code, res.message);
  const done = doneSchema.safeParse(res.body);
  if (!done.success) return fail(503, "UNAVAILABLE", "Your account could not be reached just now. Please try again.");
  await keepSession(done.data.token);
  return NextResponse.json({ next: safeNext(body.next) }, { headers: NO_STORE });
}
