import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount, forgetSession } from "@/lib/account-server";

const LINE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bodySchema = z.object({ device: z.string().regex(LINE).optional(), everywhere: z.boolean().optional() }).strict();

/**
 * Sign out of this browser (the default), one other device, or every device. Signing this browser out also forgets
 * it here, even when the store could not be reached, so a shared phone is never left signed in. Every device is only
 * reported done when the store ended them.
 */
export async function POST(request: NextRequest) {
  const body = await readBody(request, bodySchema, 300);
  if (body instanceof NextResponse) return body;
  const res = await callAccount("POST", "/v1/account/sign-out", body, true);
  // A session that has already ended is as good as signed out, everywhere included.
  const ended = res.ok || res.status === 401;
  if (body.everywhere) {
    // The other devices are only signed out when the store did it, so a failure keeps this browser signed in to try again.
    if (!ended) return fail(res.status, res.code, res.message);
    await forgetSession();
  } else if (!body.device) {
    // This browser alone: forgotten here whatever the store answered, so a shared phone is never left signed in.
    await forgetSession();
  } else if (!res.ok) {
    return fail(res.status, res.code, res.message);
  }
  return NextResponse.json({ signed_out: true }, { headers: NO_STORE });
}
