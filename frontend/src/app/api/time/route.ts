import { connection } from "next/server";

/** The server's time, so a page kept for a while, or a shopper's wrong clock, never shows the wrong season. */
export async function GET() {
  await connection();
  return Response.json({ now: Date.now() }, { headers: { "cache-control": "no-store" } });
}
