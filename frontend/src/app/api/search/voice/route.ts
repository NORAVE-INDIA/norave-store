import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { apiErrorSchema } from "@/lib/api/client";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";
import { isSameSite, readLimitedBytes } from "@/lib/request-guards";

/** A spoken search is a few seconds; the store API refuses anything over this too. */
const MAX_AUDIO = 900 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const TRY_AGAIN = "We could not hear that just now. Please try again or type your search.";

const readySchema = z.object({ ready: z.boolean() });
const heardSchema = z.object({ text: z.string() });

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

function api(init: RequestInit & { headers: Record<string, string> }, request: NextRequest, ms: number) {
  return fetch(new URL("/v1/search/voice", env.API_URL_INTERNAL), {
    ...init,
    headers: { accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers), ...init.headers },
    signal: AbortSignal.timeout(ms),
    cache: "no-store",
  });
}

/** Whether voice search is on (Groq's key saved in Mission Control). Off, the mic uses the browser's own listening. */
export async function GET(request: NextRequest) {
  try {
    const res = await api({ headers: {} }, request, 4000);
    const out = readySchema.safeParse(await res.json().catch(() => null));
    return NextResponse.json({ ready: res.ok && out.success && out.data.ready }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ ready: false }, { headers: NO_STORE });
  }
}

/** A recording in, the words heard out. The store API checks the recording and asks Groq; nothing is kept. */
export async function POST(request: NextRequest) {
  if (!isSameSite(request.headers)) return new NextResponse(null, { status: 403, headers: NO_STORE });
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data;/i.test(type)) return fail(415, "BAD_AUDIO", TRY_AGAIN);
  const body = await readLimitedBytes(request, MAX_AUDIO);
  if (body === null) return fail(413, "TOO_LONG", "That was a little long. Please say just what you are looking for.");

  let res: Response;
  try {
    // Groq has 10 seconds on the store API's side; this waits a little longer so its own answer comes through.
    res = await api({ method: "POST", headers: { "content-type": type }, body }, request, 12000);
  } catch {
    return fail(503, "UNAVAILABLE", TRY_AGAIN);
  }
  const answer: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = apiErrorSchema.safeParse(answer);
    return err.success ? fail(res.status, err.data.error.code, err.data.error.message) : fail(503, "UNAVAILABLE", TRY_AGAIN);
  }
  const heard = heardSchema.safeParse(answer);
  return heard.success ? NextResponse.json({ text: heard.data.text }, { headers: NO_STORE }) : fail(503, "UNAVAILABLE", TRY_AGAIN);
}
