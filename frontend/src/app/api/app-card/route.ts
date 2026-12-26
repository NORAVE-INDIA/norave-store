import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";
import { cookieBase } from "@/lib/analytics/ids";
import { APP_ANSWERS, APP_COOKIE, appCookies } from "@/lib/app-card";

/** The answer is one word. */
const MAX_BODY = 200;

const answerSchema = z.strictObject({ did: z.enum(APP_ANSWERS) });

/** Remembers what the shopper did with the Home Screen card, on this device only (lib/app-card.ts). */
export async function POST(request: Request) {
  const body = await readBody(request, answerSchema, MAX_BODY);
  if (body instanceof NextResponse) return body;
  const jar = await cookies();
  for (const c of appCookies(body.did, jar.get(APP_COOKIE.card)?.value)) {
    jar.set(c.name, c.value, { ...cookieBase(false), maxAge: c.maxAge });
  }
  return new NextResponse(null, { status: 204, headers: NO_STORE });
}

/** The kinds of device this shopper's account opened the store on as an app lately. Not knowing (signed out, no answer) is none. */
export async function GET() {
  const res = await callAccount("GET", "/v1/account/app");
  return NextResponse.json(res.ok ? res.body : { systems: [] }, { headers: NO_STORE });
}

const systemSchema = z.strictObject({ system: z.string().max(20) });

/** Keeps on the account that the store was opened as an app on this kind of device. */
export async function PUT(request: Request) {
  const body = await readBody(request, systemSchema, MAX_BODY);
  if (body instanceof NextResponse) return body;
  const res = await callAccount("PUT", "/v1/account/app", body);
  return new NextResponse(null, { status: res.ok ? 204 : res.status, headers: NO_STORE });
}
