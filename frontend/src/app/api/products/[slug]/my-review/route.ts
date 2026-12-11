import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, fail, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";
import { MAX_REVIEW_PHOTOS, REVIEW_LETTERS } from "@/lib/api/checkout";

const SLUG = /^[a-z0-9-]{1,120}$/;

// The largest photo as the page sends it (the store API keeps up to 180 KB of JPEG, base64 is a third longer).
const PHOTO = z.string().min(100).max(245_760);

// Write or change the review, or remove it. The store API checks it all again (letters after tidying spaces).
const body = z.union([
  z
    .object({
      stars: z.number().int().min(1).max(5),
      body: z.string().min(1).max(REVIEW_LETTERS.max * 4),
      photos: z.array(PHOTO).max(MAX_REVIEW_PHOTOS),
      keep_photos: z.boolean(),
    })
    .strict(),
  z.object({ remove: z.literal(true) }).strict(),
]);

const path = (slug: string) => `/v1/products/${slug}/my-review`;

/** The signed in shopper's own review of a piece from its page (anyone may review, owner 11 Dec 2026), and the order in which they kept it, if any. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG.test(slug)) return fail(404, "NOT_FOUND", "We could not find that piece.");
  return answer(await callAccount("GET", path(slug)));
}

/** Writes, changes or removes that review; the answer is the review as it is now. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG.test(slug)) return fail(404, "NOT_FOUND", "We could not find that piece.");
  const sent = await readBody(request, body, 1_000_000);
  if (sent instanceof NextResponse) return sent;
  return answer("remove" in sent ? await callAccount("DELETE", path(slug)) : await callAccount("PUT", path(slug), sent));
}
