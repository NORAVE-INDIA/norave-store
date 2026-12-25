import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { cookieBase } from "@/lib/analytics/ids";
import { APP_ANSWERS, APP_COOKIE, appCookies } from "@/lib/app-card";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

/** The answer is one word. */
const MAX_BODY = 200;

const answerSchema = z.strictObject({ did: z.enum(APP_ANSWERS) });

/** Remembers what the shopper did with the Home Screen card, on this device only (lib/app-card.ts). */
export async function POST(request: Request) {
  // Only this store's own pages can answer: another site cannot put the card to rest for a shopper.
  if (!isSameSite(request.headers) || !isJson(request.headers)) return new NextResponse(null, { status: 403 });
  let body: unknown = null;
  try {
    body = JSON.parse((await readLimited(request, MAX_BODY)) ?? "null");
  } catch {
    // Not JSON: refused below.
  }
  const answer = answerSchema.safeParse(body);
  if (!answer.success) {
    return NextResponse.json({ error: { code: "BAD_ANSWER", message: "Say what happened with the card." } }, { status: 400 });
  }
  const jar = await cookies();
  for (const c of appCookies(answer.data.did, jar.get(APP_COOKIE.card)?.value)) {
    jar.set(c.name, c.value, { ...cookieBase(false), maxAge: c.maxAge });
  }
  return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
}
