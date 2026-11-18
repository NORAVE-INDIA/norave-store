import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const JOIN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Leave one Notify me list from the account page. Only the signed in shopper's own join can go (the store API checks). */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const body = await readBody(request, z.object({}).strict(), 50);
  if (body instanceof NextResponse) return body;
  const { id } = await params;
  if (!JOIN_ID.test(id)) return fail(400, "BAD_REQUEST", "Something in that was not right.");
  const res = await callAccount("DELETE", `/v1/account/lists/${id}`);
  if (!res.ok) return fail(res.status, res.code, res.message);
  return NextResponse.json({ left: true }, { headers: NO_STORE });
}
