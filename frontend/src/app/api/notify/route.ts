import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { COOKIE, cookieBase, secondsToIstMidnight, VISIT_ID, VISITOR_ID, YEAR_S } from "@/lib/analytics/ids";
import { PEOPLE_COOKIE, TOKEN_FORMAT } from "@/lib/analytics/ids-people";
import { env } from "@/lib/env";
import { originHeaders } from "@/lib/origin-lock";

/** A join is tiny: a list, one contact and a hidden field. */
const MAX_BODY = 2_000;

const bodySchema = z.object({
  list: z.object({ kind: z.enum(["product", "collection"]), slug: z.string().regex(/^[a-z0-9-]{1,120}$/) }),
  contact: z.string().max(300).default(""),
  website: z.string().max(300).default(""),
});

const answerSchema = z.object({ joined: z.boolean(), already: z.boolean(), contact: z.string(), token: z.string() });
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional() }) });

const NO_STORE = { "cache-control": "no-store" };
const TRY_AGAIN = "We could not save that just now. Please try again.";

function fail(status: number, code: string, message: string, fields?: Record<string, string>) {
  return NextResponse.json({ error: { code, message, fields } }, { status, headers: NO_STORE });
}

/** The shopper's address as the edge saw it, passed on only so the store API's rate limit is per shopper. */
function clientIp(request: NextRequest): Record<string, string> {
  const ip = request.headers.get("x-norave-client-ip") ?? request.headers.get("cf-connecting-ip");
  return ip ? { "x-norave-client-ip": ip } : {};
}

/**
 * Joining a Notify me list. The page sends the list and what the shopper typed; the one tap token, the visit and
 * the answer to the notice come from the shopper's cookies. The token lasts a year after Allow and until midnight
 * IST otherwise, and no visitor number is tied to a person unless the shopper allowed it. The store API alone
 * writes the list_join event: nothing the page sends can fake it.
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY) return fail(413, "BODY_TOO_LARGE", "That is too much to send.");
  let parsed: z.infer<typeof bodySchema>;
  try {
    const result = bodySchema.safeParse(JSON.parse(raw));
    if (!result.success) return fail(400, "BAD_REQUEST", "Something in that was not right.");
    parsed = result.data;
  } catch {
    return fail(400, "BAD_REQUEST", "Something in that was not right.");
  }

  const jar = await cookies();
  const choice = jar.get(COOKIE.choice)?.value;
  const consent = choice === "all" || choice === "day" ? choice : "";
  const held = jar.get(PEOPLE_COOKIE.token)?.value ?? "";
  const visit = jar.get(COOKIE.visit)?.value ?? "";
  const visitor = consent === "all" ? (jar.get(COOKIE.visitor)?.value ?? "") : "";

  let res: Response;
  try {
    res = await fetch(new URL("/v1/notify", env.API_URL_INTERNAL), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...clientIp(request) },
      body: JSON.stringify({
        list: parsed.list,
        contact: parsed.contact,
        token: TOKEN_FORMAT.test(held) ? held : "",
        visit: VISIT_ID.test(visit) ? visit : "",
        visitor: VISITOR_ID.test(visitor) ? visitor : "",
        consent,
        website: parsed.website,
      }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return fail(503, "UNAVAILABLE", TRY_AGAIN);
  }

  // A hidden field was filled: a robot. It is told all is well and nothing was kept.
  if (res.status === 202) return NextResponse.json({ joined: true, already: false, contact: "" }, { headers: NO_STORE });

  if (!res.ok) {
    const err = errorSchema.safeParse(await res.json().catch(() => null));
    // A token that no longer works is forgotten, so the page asks for details next time.
    if (res.status === 401) {
      jar.delete(PEOPLE_COOKIE.token);
      jar.delete(PEOPLE_COOKIE.known);
    }
    if (err.success) return fail(res.status, err.data.error.code, err.data.error.message, err.data.error.fields);
    return res.status === 429 ? fail(429, "RATE_LIMITED", "Too many tries. Please wait a moment.") : fail(502, "UNAVAILABLE", TRY_AGAIN);
  }

  const answer = answerSchema.safeParse(await res.json().catch(() => null));
  if (!answer.success) return fail(502, "UNAVAILABLE", TRY_AGAIN);
  const { token, ...shown } = answer.data;
  if (TOKEN_FORMAT.test(token)) {
    const maxAge = consent === "all" ? YEAR_S : secondsToIstMidnight();
    jar.set(PEOPLE_COOKIE.token, token, { ...cookieBase(), maxAge });
    jar.set(PEOPLE_COOKIE.known, "1", { ...cookieBase(false), maxAge });
  }
  return NextResponse.json(shown, { headers: NO_STORE });
}
