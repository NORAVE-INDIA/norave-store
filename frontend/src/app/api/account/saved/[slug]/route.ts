import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { fail, NO_STORE, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function move(request: NextRequest, slug: string, method: "PUT" | "DELETE") {
  const body = await readBody(request, z.object({}).strict(), 50);
  if (body instanceof NextResponse) return body;
  if (!SLUG.test(slug) || slug.length > 200) return fail(400, "BAD_REQUEST", "Something in that was not right.");
  const res = await callAccount(method, `/v1/account/saved/${slug}`);
  if (!res.ok) return fail(res.status, res.code, res.message);
  return NextResponse.json({ saved: method === "PUT" }, { headers: NO_STORE });
}

/** Saves a piece for the signed in shopper (the heart). */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return move(request, (await params).slug, "PUT");
}

/** Lets a saved piece go. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return move(request, (await params).slug, "DELETE");
}
