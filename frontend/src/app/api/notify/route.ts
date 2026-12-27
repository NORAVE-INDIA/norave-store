import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { COOKIE, cookieBase, secondsToIstMidnight, VISIT_ID, VISITOR_ID, YEAR_S } from "@/lib/analytics/ids";
import { HONEYPOT, PEOPLE_COOKIE, TOKEN_FORMAT } from "@/lib/analytics/ids-people";
import { ACCOUNT_COOKIE, TOKEN } from "@/lib/api/account";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

/** A join is tiny: a list, one contact and a hidden field. */
const MAX_BODY = 2_000;

const bodySchema = z.object({
  list: z.object({ kind: z.enum(["product", "collection", "variant", "signup"]), slug: z.string().regex(/^[a-z0-9-]{1,120}$/) }),
  contact: z.string().max(300).default(""),
  [HONEYPOT]: z.string().max(300).default(""),
  /** A signed in shopper also asked for emails about every new batch (the store API uses it only with a session). */
  batch_emails: z.boolean().default(false),
  /** The words the form showed and those beside the batch box, kept with the shopper's yes. */
  words: z.string().max(1000).default(""),
  box_words: z.string().max(1000).default(""),
  /** A signup's offers box was ticked, with its words (step 15g); the store API uses it only for a signup. */
  offers: z.boolean().default(false),
  offers_words: z.string().max(1000).default(""),
});

/** The store API says only that the shopper joined, the masked form of what was typed (none for one tap) and a token. */
const answerSchema = z.object({ joined: z.boolean(), contact: z.string().optional(), token: z.string().optional() });
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional() }) });

const NO_STORE = { "cache-control": "no-store" };
const TRY_AGAIN = "We could not save that just now. Please try again.";

function fail(status: number, code: string, message: string, fields?: Record<string, string>) {
  return NextResponse.json({ error: { code, message, fields } }, { status, headers: NO_STORE });
}

/**
 * Joining a Notify me list. The page sends the list and what the shopper typed; the one tap token, the visit and
 * the answer to the notice come from the shopper's cookies. The token lasts a year after Allow and until midnight
 * IST otherwise, and no visitor number is tied to a person unless the shopper allowed it. The store API alone
 * writes the list_join event: nothing the page sends can fake it.
 */
export async function POST(request: NextRequest) {
  // Only this site's own pages may join a list: a form posted from another site is refused. A script can fake these
  // headers, so the store API also limits joins per address and network.
  if (!isSameSite(request.headers) || !isJson(request.headers)) return new NextResponse(null, { status: 403, headers: NO_STORE });
  const raw = await readLimited(request, MAX_BODY);
  if (raw === null) return fail(413, "BODY_TOO_LARGE", "That is too much to send.");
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
  // Signed in, the store API joins with the account when nothing was typed (S8b-3).
  const session = jar.get(ACCOUNT_COOKIE)?.value ?? "";

  let res: Response;
  try {
    res = await fetch(new URL("/v1/notify", env.API_URL_INTERNAL), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...originHeaders(env.ORIGIN_SECRET),
        ...shopperHeaders(request.headers),
        ...(TOKEN.test(session) ? { "x-norave-session": session } : {}),
      },
      body: JSON.stringify({
        list: parsed.list,
        contact: parsed.contact,
        token: TOKEN_FORMAT.test(held) ? held : "",
        visit: VISIT_ID.test(visit) ? visit : "",
        visitor: VISITOR_ID.test(visitor) ? visitor : "",
        consent,
        [HONEYPOT]: parsed[HONEYPOT],
        batch_emails: parsed.batch_emails,
        words: parsed.words,
        box_words: parsed.batch_emails ? parsed.box_words : "",
        offers: parsed.offers && parsed.list.kind === "signup",
        offers_words: parsed.offers ? parsed.offers_words : "",
      }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return fail(503, "UNAVAILABLE", TRY_AGAIN);
  }

  // A hidden field was filled: a robot. It is told all is well and nothing was kept.
  if (res.status === 202) return NextResponse.json({ joined: true }, { headers: NO_STORE });

  if (!res.ok) {
    const err = errorSchema.safeParse(await res.json().catch(() => null));
    // A token that no longer works is forgotten, so the page asks for details next time.
    if (res.status === 401) {
      jar.delete(PEOPLE_COOKIE.token);
      jar.delete(PEOPLE_COOKIE.known);
    }
    // The piece opened since the page was drawn: its cached page is dropped now, so the refresh shows it open.
    if (res.status === 409) revalidateTag(parsed.list.kind === "collection" ? "collections" : "products", { expire: 0 });
    if (err.success) return fail(res.status, err.data.error.code, err.data.error.message, err.data.error.fields);
    return res.status === 429 ? fail(429, "RATE_LIMITED", "Too many tries. Please wait a moment.") : fail(503, "UNAVAILABLE", TRY_AGAIN);
  }

  const answer = answerSchema.safeParse(await res.json().catch(() => null));
  if (!answer.success) return fail(503, "UNAVAILABLE", TRY_AGAIN);
  const { token, ...shown } = answer.data;
  if (token && TOKEN_FORMAT.test(token)) {
    const maxAge = consent === "all" ? YEAR_S : secondsToIstMidnight();
    jar.set(PEOPLE_COOKIE.token, token, { ...cookieBase(), maxAge });
    jar.set(PEOPLE_COOKIE.known, "1", { ...cookieBase(false), maxAge });
  }
  return NextResponse.json(shown, { headers: NO_STORE });
}
