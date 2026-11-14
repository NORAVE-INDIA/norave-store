import { type NextRequest, NextResponse } from "next/server";

import { env } from "@/lib/env";
import { ORIGIN_HEADER, originAllowed, originHeaders } from "@/lib/origin-lock";
import { isMissingPage, type ApiAnswer } from "@/lib/seo/missing-page";

/** Where a missing page is sent. No route has this name, so Next answers its real 404 page with a 404 status. */
const MISSING_PATH = "/page-not-found";

async function askApi(path: string): Promise<ApiAnswer | null> {
  try {
    const res = await fetch(new URL(path, env.API_URL_INTERNAL), {
      headers: { Accept: "application/json", ...originHeaders(env.ORIGIN_SECRET) },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

/**
 * Origin lock: the website only answers requests that came through our
 * Cloudflare Worker, so its public run.app address cannot bypass Cloudflare.
 *
 * Missing pages: a product that does not exist, or a contact page with nothing
 * published, answers a real 404 instead of a 200 (see lib/seo/missing-page.ts).
 */
export async function proxy(request: NextRequest) {
  if (!originAllowed(request.headers.get(ORIGIN_HEADER), process.env.ORIGIN_SECRET, process.env.APP_ENV)) {
    return new NextResponse("This address only answers through the NORAVE website.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if ((request.method === "GET" || request.method === "HEAD") && (await isMissingPage(request.nextUrl.pathname, askApi))) {
    return NextResponse.rewrite(new URL(MISSING_PATH, request.url));
  }
  return NextResponse.next();
}
