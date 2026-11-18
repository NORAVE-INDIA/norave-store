import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { env } from "@/lib/env";

/**
 * Search engines may crawl only the production store; local and staging are closed to them.
 * Read on each request (connection), so a staging run (APP_ENV=staging) never lets them in.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  if (process.env.APP_ENV !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    // Search results are endless variations of the same pieces, and the account pages belong to one shopper each:
    // crawlers skip them.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/preview", "/search", "/account", "/sign-in", "/auth/"] },
    sitemap: `${env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "")}/sitemap.xml`,
  };
}
