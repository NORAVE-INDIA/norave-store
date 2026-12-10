import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";

// Pages no crawler needs: endless search variations, and pages that belong to one shopper or one order.
const CLOSED = ["/api/", "/preview", "/search", "/v2/search", "/account", "/sign-in", "/auth/", "/checkout", "/orders/", "/track/", "/team-device"];

// Crawlers that collect pages to train AI models. Search and answer crawlers (Googlebot, Bingbot, OAI-SearchBot,
// ChatGPT-User, PerplexityBot, Claude-SearchBot, Applebot) are never named: a crawler named in its own group would
// skip the shared group's closed pages. Google-Extended is a word Google reads for training, not a visitor.
export const TRAINING_CRAWLERS = ["GPTBot", "ClaudeBot", "CCBot", "Applebot-Extended", "Meta-ExternalAgent", "Google-Extended"];

/**
 * Search engines may crawl only the production store; local and staging are closed to them. Training crawlers are
 * kept out too when the owner switches them off in Mission Control (Site content, Search results).
 * Read on each request (connection), so a staging run (APP_ENV=staging) never lets them in.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  if (process.env.APP_ENV !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  const site = await loadSite();
  // When the settings cannot be read, training crawlers are kept out: crawlers keep robots.txt for a while, and a
  // short outage must never let in what the owner switched off.
  const trainingOff = site.state !== "ready" || site.site.seo.ai_training_off;
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: CLOSED }, ...(trainingOff ? [{ userAgent: TRAINING_CRAWLERS, disallow: "/" }] : [])],
    sitemap: `${env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "")}/sitemap.xml`,
  };
}
