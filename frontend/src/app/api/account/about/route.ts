import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { callAccount } from "@/lib/account-server";

const aboutSchema = z
  .object({
    birth_day: z.number().int().min(0).max(31),
    birth_month: z.number().int().min(0).max(12),
    age_range: z.string().max(10),
    gender: z.string().max(20),
  })
  .strict();

/** About you (onboarding O2): the birthday as day and month, the age range and gender. The store API checks them. */
export async function PUT(request: NextRequest) {
  const body = await readBody(request, aboutSchema, 300);
  if (body instanceof NextResponse) return body;
  return answer(await callAccount("PUT", "/v1/account/me/about", body));
}
