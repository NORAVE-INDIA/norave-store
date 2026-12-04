import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const saveSchema = z.object({ kind: z.string().max(20), size: z.string().max(40) }).strict();

/** The signed in shopper's sizes, one per kind, and the sizes each kind offers (Phase 4). Signed out answers nothing. */
export async function GET() {
  const res = await callAccount("GET", "/v1/account/sizes");
  if (!res.ok && res.status === 401) return NextResponse.json({ mine: {}, choices: {} }, { headers: NO_STORE });
  return answer(res);
}

/** Keeps one size for a kind, or forgets it when the size is empty. The store API checks the size is one it sells. */
export async function PUT(request: NextRequest) {
  const body = await readBody(request, saveSchema, 200);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("PUT", "/v1/account/sizes", body));
}
