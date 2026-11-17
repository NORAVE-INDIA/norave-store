import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { callAccount, forgetSession } from "@/lib/account-server";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

const NO_STORE = { "cache-control": "no-store" };

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

const updateSchema = z
  .object({ name: z.string().max(200).optional(), batch_emails: z.boolean().optional() })
  .strict()
  .refine((v) => v.name !== undefined || v.batch_emails !== undefined);
const deleteSchema = z.object({ email: z.string().max(320) }).strict();

/** A change from this site's own page, as JSON and small; anything else is refused before the store API is asked. */
async function readBody<T>(request: NextRequest, schema: z.ZodType<T>): Promise<T | NextResponse> {
  if (!isSameSite(request.headers) || !isJson(request.headers)) return fail(403, "FORBIDDEN", "That cannot be done from here.");
  const raw = await readLimited(request, 1000);
  if (raw === null) return fail(413, "BODY_TOO_LARGE", "That is too much to send.");
  try {
    const r = schema.safeParse(JSON.parse(raw));
    return r.success ? r.data : fail(400, "BAD_REQUEST", "Something in that was not right.");
  } catch {
    return fail(400, "BAD_REQUEST", "Something in that was not right.");
  }
}

function answer(res: Awaited<ReturnType<typeof callAccount>>) {
  return res.ok ? NextResponse.json(res.body, { headers: NO_STORE }) : fail(res.status, res.code, res.message);
}

/** The account's name and the batch emails choice. */
export async function PATCH(request: NextRequest) {
  const body = await readBody(request, updateSchema);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("PATCH", "/v1/account/me", body));
}

/** Deletes the account once the shopper typed its email, then forgets it on this browser. */
export async function DELETE(request: NextRequest) {
  const body = await readBody(request, deleteSchema);
  if (body instanceof NextResponse) return body;
  const res = await callAccount("DELETE", "/v1/account/me", body, true);
  if (res.ok) await forgetSession();
  return answer(res);
}
