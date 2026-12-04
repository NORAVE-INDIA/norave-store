import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { cleanCode, dropCode, keepCode } from "@/lib/api/code";
import { bagFail, callBag } from "@/lib/bag-server";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

const trySchema = z.object({ code: z.string().max(60) });

/**
 * A redeem code typed in the bag or at checkout (Phase 7, step 7b2). The store answers the bag with the code taken
 * off, or why it gives nothing. A code that exists is kept for 30 days (it applies once the bag reaches it); a wrong
 * one is not, and counts towards this network's tries for the day. Only this site's own pages may ask.
 */
export async function POST(request: NextRequest) {
  if (!isSameSite(request.headers) || !isJson(request.headers)) return bagFail(403, "FORBIDDEN", "That cannot be done from here.");
  const raw = await readLimited(request, 300);
  if (raw === null) return bagFail(413, "BODY_TOO_LARGE", "That is too much to send.");
  let typed: string;
  try {
    const r = trySchema.safeParse(JSON.parse(raw));
    if (!r.success) return bagFail(400, "BAD_REQUEST", "Something in that was not right.");
    typed = r.data.code;
  } catch {
    return bagFail(400, "BAD_REQUEST", "Something in that was not right.");
  }
  const res = await callBag(request, "POST", "/v1/bag/code", { code: typed });
  // The minute's limit on codes (5) is said as what it is, not as a limit on bag changes.
  if (res.status === 429 && (await res.clone().json().catch(() => null))?.error?.code === "RATE_LIMITED")
    return bagFail(429, "RATE_LIMITED", "That is a lot of codes in a minute. Please wait a moment, then try again.");
  if (!res.ok) return res;
  const bag = (await res.clone().json().catch(() => null)) as { code_keep?: unknown } | null;
  const jar = await cookies();
  const text = cleanCode(typed);
  if (bag?.code_keep === true && text) keepCode(jar, text);
  else dropCode(jar);
  return res;
}

/** Takes the code away: the bag is shown at its full price again. */
export async function DELETE(request: NextRequest) {
  if (!isSameSite(request.headers)) return bagFail(403, "FORBIDDEN", "That cannot be done from here.");
  dropCode(await cookies());
  return callBag(request, "GET", "/v1/bag", undefined, true);
}
