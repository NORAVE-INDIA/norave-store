import type { MetadataRoute } from "next";

// Read when asked, so a staging run (APP_ENV=staging) never lets search engines in.
export const dynamic = "force-dynamic";

/** Search engines may crawl only the production store; local and staging are closed to them. */
export default function robots(): MetadataRoute.Robots {
  if (process.env.APP_ENV !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return { rules: { userAgent: "*", allow: "/" } };
}
