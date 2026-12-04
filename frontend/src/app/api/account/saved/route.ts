import { NextResponse } from "next/server";

import { answer, NO_STORE } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

/** The signed in shopper's saved pieces (Phase 4). Signed out answers an empty list, so hearts simply show empty. */
export async function GET() {
  const res = await callAccount("GET", "/v1/account/saved");
  if (!res.ok && res.status === 401) return NextResponse.json({ pieces: [] }, { headers: NO_STORE });
  return answer(res);
}
