import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, fail, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Removes one of the shopper's saved addresses. Orders keep their own copy, so nothing placed changes. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const body = await readBody(request, z.object({}).strict(), 50);
  if (body instanceof NextResponse) return body;
  const { id } = await params;
  if (!ID.test(id)) return fail(400, "BAD_REQUEST", "Something in that was not right.");
  return answer(await callAccount("DELETE", `/v1/addresses/${id}`));
}
