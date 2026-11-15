import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { COOKIE, cookieBase, randomId, VISITOR_ID, YEAR_S } from "@/lib/analytics/ids";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

/** The answer is one word. */
const MAX_BODY = 200;

/**
 * The answer to the notice. Allow keeps a visitor number on this device for a year, so visits join up; Only today
 * forgets any number, so the shopper is counted for the day alone. Either way the notice does not come back.
 */
export async function POST(request: Request) {
  // Only the notice on this site's own pages can answer it: another site cannot choose Allow for a shopper.
  if (!isSameSite(request.headers) || !isJson(request.headers)) return new NextResponse(null, { status: 403 });
  const raw = await readLimited(request, MAX_BODY);
  let body: unknown = null;
  try {
    body = raw === null ? null : JSON.parse(raw);
  } catch {
    body = null;
  }
  const choice = body && typeof body === "object" ? (body as { choice?: unknown }).choice : undefined;
  if (choice !== "all" && choice !== "day") {
    return NextResponse.json({ error: { code: "BAD_CHOICE", message: "Choose to allow or to count today only." } }, { status: 400 });
  }
  const jar = await cookies();
  // The page reads this one to know the notice was answered, so it is not HttpOnly. It holds only the answer.
  jar.set(COOKIE.choice, choice, { ...cookieBase(false), maxAge: YEAR_S });
  if (choice === "all") {
    const have = jar.get(COOKIE.visitor)?.value;
    jar.set(COOKIE.visitor, have && VISITOR_ID.test(have) ? have : randomId(), { ...cookieBase(), maxAge: YEAR_S });
  } else {
    jar.delete(COOKIE.visitor);
  }
  return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
}
