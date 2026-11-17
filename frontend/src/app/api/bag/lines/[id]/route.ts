import type { NextRequest } from "next/server";
import { z } from "zod";

import { LINE_ID, MAX_QUANTITY } from "@/lib/api/bag";
import { bagFail, callBag } from "@/lib/bag-server";
import { isJson, isSameSite, readLimited } from "@/lib/request-guards";

type Params = { params: Promise<{ id: string }> };

const setSchema = z.object({ quantity: z.number().int().min(1).max(MAX_QUANTITY) });

/** Changes how many of one line. Only this site's own pages may. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isSameSite(request.headers) || !isJson(request.headers)) return bagFail(403, "FORBIDDEN", "That cannot be done from here.");
  if (!LINE_ID.test(id)) return bagFail(404, "NOT_FOUND", "That is not in your bag any more.");
  const raw = await readLimited(request, 200);
  if (raw === null) return bagFail(413, "BODY_TOO_LARGE", "That is too much to send.");
  try {
    const r = setSchema.safeParse(JSON.parse(raw));
    if (!r.success) return bagFail(400, "BAD_REQUEST", "Something in that was not right.");
    return callBag(request, "PATCH", `/v1/bag/lines/${id}`, r.data);
  } catch {
    return bagFail(400, "BAD_REQUEST", "Something in that was not right.");
  }
}

/** Takes one line out of the bag. Only this site's own pages may. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isSameSite(request.headers)) return bagFail(403, "FORBIDDEN", "That cannot be done from here.");
  if (!LINE_ID.test(id)) return bagFail(404, "NOT_FOUND", "That is not in your bag any more.");
  return callBag(request, "DELETE", `/v1/bag/lines/${id}`, {});
}
