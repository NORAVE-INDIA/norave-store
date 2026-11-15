import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { COOKIE, cookieBase, dayIdIsToday, newDayId, secondsToIstMidnight, VISIT_ID, VISIT_S, VISITOR_ID } from "@/lib/analytics/ids";
import { env } from "@/lib/env";
import { originHeaders, shopperHeaders } from "@/lib/origin-lock";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

/**
 * A batch from the page is small: the store API takes at most 50 events and 16 KB with the visit's own details
 * (browser, first page, where they came from) added, so the page's part stays under 14 KB, counted in bytes.
 */
const MAX_BODY = 14_000;

const batchSchema = z.object({
  landing: z.string().max(600).nullish(),
  referrer: z.string().max(600).nullish(),
  events: z
    .array(
      z.object({
        name: z.string().min(1).max(40),
        path: z.string().max(300),
        at: z.string().max(40),
        props: z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()])).default({}),
      }),
    )
    .min(1)
    .max(50),
});

/** Cloudflare's visitor place, which our Worker sends percent encoded; trimmed, and empty on local runs. */
function place(request: NextRequest, name: string): string {
  const raw = request.headers.get(name) ?? "";
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    value = "";
  }
  return value.trim().slice(0, 100);
}

/**
 * The page's batches of events, passed to the store API with the visit they belong to. The visitor number travels
 * only when the shopper allowed it; the day number always. Counting never fails the page: any problem answers 204.
 */
export async function POST(request: NextRequest) {
  // Only this site's own pages send JSON here; another site's page cannot make its readers count as visits.
  if (!isSameSite(request.headers) || !isJson(request.headers)) return new NextResponse(null, { status: 403 });
  const raw = await readLimited(request, MAX_BODY);
  if (raw === null) return new NextResponse(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const batch = batchSchema.safeParse(body);
  if (!batch.success) return new NextResponse(null, { status: 400 });

  const jar = await cookies();
  const now = new Date();
  const consent = jar.get(COOKIE.choice)?.value === "all";
  const visitor = consent ? (jar.get(COOKIE.visitor)?.value ?? "") : "";
  const kept = jar.get(COOKIE.day)?.value;
  const day = dayIdIsToday(kept, now) ? kept : newDayId(now);
  const visit = jar.get(COOKIE.visit)?.value ?? "";

  const payload = {
    visit: {
      id: VISIT_ID.test(visit) ? visit : "",
      visitor: VISITOR_ID.test(visitor) ? visitor : "",
      day,
      consent,
      landing: batch.data.landing ?? "",
      referrer: batch.data.referrer ?? "",
      user_agent: (request.headers.get("user-agent") ?? "").slice(0, 400),
      city: place(request, "cf-ipcity"),
      region: place(request, "cf-region"),
      team: jar.get(COOKIE.team)?.value ?? "",
    },
    events: batch.data.events,
  };

  let answer: unknown = null;
  try {
    const res = await fetch(new URL("/v1/events", env.API_URL_INTERNAL), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...shopperHeaders(request.headers) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (res.ok) answer = await res.json().catch(() => null);
  } catch {
    // The store API could not be reached: this batch is lost, the page carries on.
  }

  jar.set(COOKIE.day, day, { ...cookieBase(), maxAge: secondsToIstMidnight(now) });
  const id = answer && typeof answer === "object" ? (answer as { visit?: unknown }).visit : undefined;
  if (typeof id === "string" && VISIT_ID.test(id)) jar.set(COOKIE.visit, id, { ...cookieBase(), maxAge: VISIT_S });
  return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
}
