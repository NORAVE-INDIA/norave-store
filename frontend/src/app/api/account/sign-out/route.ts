import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { callAccount, forgetSession } from "@/lib/account-server";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

const NO_STORE = { "cache-control": "no-store" };
const LINE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bodySchema = z.object({ device: z.string().regex(LINE).optional(), everywhere: z.boolean().optional() }).strict();

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

/**
 * Sign out of this browser (the default), one other device, or every device. Signing this browser out also forgets
 * it here, even when the store could not be reached, so a shared phone is never left signed in.
 */
export async function POST(request: NextRequest) {
  if (!isSameSite(request.headers) || !isJson(request.headers)) return fail(403, "FORBIDDEN", "That cannot be done from here.");
  const raw = await readLimited(request, 300);
  if (raw === null) return fail(413, "BODY_TOO_LARGE", "That is too much to send.");
  let body: z.infer<typeof bodySchema>;
  try {
    const r = bodySchema.safeParse(JSON.parse(raw || "{}"));
    if (!r.success) return fail(400, "BAD_REQUEST", "Something in that was not right.");
    body = r.data;
  } catch {
    return fail(400, "BAD_REQUEST", "Something in that was not right.");
  }
  const res = await callAccount("POST", "/v1/account/sign-out", body);
  const thisBrowser = !body.device;
  if (thisBrowser) await forgetSession();
  if (!res.ok && !thisBrowser) return fail(res.status, res.code, res.message);
  return NextResponse.json({ signed_out: true }, { headers: NO_STORE });
}
