import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { callAccount, forgetSession } from "@/lib/account-server";

const updateSchema = z
  .object({
    name: z.string().max(200).optional(),
    batch_emails: z.boolean().optional(),
    offers_emails: z.boolean().optional(),
    review_emails: z.boolean().optional(),
    // Where a message choice was made and the words shown beside it, kept in the choice record.
    place: z.enum(["account", "welcome", "order"]).optional(),
    words: z.string().max(1000).optional(),
  })
  .strict()
  .refine((v) => v.name !== undefined || v.batch_emails !== undefined || v.offers_emails !== undefined || v.review_emails !== undefined);
const deleteSchema = z.object({ email: z.string().max(320) }).strict();

/** The account's name and its message choices. */
export async function PATCH(request: NextRequest) {
  const body = await readBody(request, updateSchema);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("PATCH", "/v1/account/me", body));
}

/** Deletes the account once the shopper typed its email, then forgets it on this browser. */
export async function DELETE(request: NextRequest) {
  const body = await readBody(request, deleteSchema);
  if (body instanceof NextResponse) return body;
  const res = await callAccount("DELETE", "/v1/account/me", body, true);
  if (res.ok) await forgetSession();
  return answer(res);
}
