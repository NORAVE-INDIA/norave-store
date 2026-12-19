import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const pictureSchema = z.object({ picture: z.string().max(50) }).strict();
// The base64 of a small square photo: the store API takes up to 180 KB of picture.
const photoSchema = z.object({ photo: z.string().min(100).max(250_000) }).strict();

/** The picture (onboarding O3): a NORAVÉ picture, the initial, or "" for Google's photo. The store API checks it. */
export async function PUT(request: NextRequest) {
  const body = await readBody(request, pictureSchema, 200);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("PUT", "/v1/account/me/picture", body));
}

/** Their own photo, a square JPEG the page made small; the store API saves it again from its pixels. */
export async function POST(request: NextRequest) {
  const body = await readBody(request, photoSchema, 256_000);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("PUT", "/v1/account/me/photo", body));
}
