import type { NextRequest } from "next/server";

import { env } from "@/lib/env";

/**
 * An address on this store to send the shopper to. A built store runs behind its host, where a request only knows the
 * server's inside address (https://0.0.0.0:8080, found on staging and production on 2 Dec 2026), so it uses the
 * store's public address. `next dev` keeps the address the page was opened on, so a phone on the Wi-Fi address stays
 * on it.
 */
export function storeUrl(path: string, request: NextRequest): URL {
  return new URL(path, process.env.NODE_ENV === "production" ? env.NEXT_PUBLIC_SITE_URL : request.nextUrl);
}
