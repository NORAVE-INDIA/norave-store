import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answer, readBody } from "@/lib/account-route";
import { openShare, SHARE_KEY, shareSeen, startShareCode } from "@/lib/share-server";

/**
 * A share link's three steps (Phase 17b), from this site's own pages only: send a code to an email, open the link with
 * the code (or straight in without a gate), and note time and a look seen. The keys stay in HttpOnly cookies.
 */
const bodies = {
  code: z.object({ email: z.string().max(320) }).strict(),
  open: z.object({ code: z.string().max(20).default("") }).strict(),
  seen: z.object({ seconds: z.number().int().min(0).max(60), look: z.string().max(80).default("") }).strict(),
};

export async function POST(request: NextRequest, { params }: { params: Promise<{ key: string; action: string }> }) {
  const { key, action } = await params;
  if (!SHARE_KEY.test(key) || !(action in bodies)) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "This link has ended. Ask the person who sent it for a new one." } }, { status: 404 });
  }
  if (action === "code") {
    const body = await readBody(request, bodies.code);
    if (body instanceof NextResponse) return body;
    return answer(await startShareCode(key, body.email));
  }
  if (action === "open") {
    const body = await readBody(request, bodies.open);
    if (body instanceof NextResponse) return body;
    return answer(await openShare(key, body.code));
  }
  const body = await readBody(request, bodies.seen);
  if (body instanceof NextResponse) return body;
  return answer(await shareSeen(key, body.seconds, body.look));
}
