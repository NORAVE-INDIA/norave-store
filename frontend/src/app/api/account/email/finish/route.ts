import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { agentOf, fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount, keepSession } from "@/lib/account-server";
import { CODE, CODE_COOKIE, CODE_COOKIE_PATH, TOKEN } from "@/lib/api/account";

const bodySchema = z.object({ code: z.string().max(20) }).strict();
const finishedSchema = z.object({ token: z.string().regex(TOKEN), next: z.string(), is_new: z.boolean(), has_password: z.boolean() });

/**
 * Signs in with the code the shopper typed. The code's secret comes from this browser's own cookie, so a code only
 * works where it was asked for. A wrong code can be tried again; a code that ran out needs a new one.
 */
export async function POST(request: NextRequest) {
  const body = await readBody(request, bodySchema, 200);
  if (body instanceof NextResponse) return body;
  const jar = await cookies();
  const flow = jar.get(CODE_COOKIE)?.value ?? "";
  const code = body.code.replace(/\s/g, "");
  if (!TOKEN.test(flow)) return fail(410, "CODE_EXPIRED", "That code has run out or was tried too many times. Please ask for a new one.");
  if (!CODE.test(code)) return fail(422, "CODE_WRONG", "That code is not right. Please check it and try again.");
  const res = await callAccount("POST", "/v1/account/email/finish", { flow, code, agent: agentOf(request) }, true);
  if (!res.ok) {
    if (res.code === "CODE_EXPIRED") jar.delete({ name: CODE_COOKIE, path: CODE_COOKIE_PATH });
    return fail(res.status, res.code, res.message);
  }
  const done = finishedSchema.safeParse(res.body);
  if (!done.success) return fail(503, "UNAVAILABLE", "Your account could not be reached just now. Please try again.");
  jar.delete({ name: CODE_COOKIE, path: CODE_COOKIE_PATH });
  await keepSession(done.data.token);
  return NextResponse.json({ next: done.data.next, is_new: done.data.is_new, has_password: done.data.has_password }, { headers: NO_STORE });
}
