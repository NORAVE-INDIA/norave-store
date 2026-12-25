import type { NextConfig } from "next";

import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // Small self contained server for the Docker image (Cloud Run).
  output: "standalone",
  // The answer does not name the framework.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env.NODE_ENV === "production", process.env.NEXT_PUBLIC_API_URL || "http://localhost:8100") }];
  },
  // Local development only: lets a phone on the same Wi-Fi (192.168.x.x) open the dev site and run it.
  // Without this the dev server refuses the page's scripts from that address and nothing responds to taps.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
  // The Next.js "N" badge sits over the bottom left corner on phones (over the theme button).
  devIndicators: false,
  // Crawlers get the title, description and share tags inside <head>, where they read them; shoppers keep the
  // faster streamed page. This replaces Next.js' own list (copied from Next 16.4), adding Googlebot, which Next
  // streams to because it runs JavaScript, and Pinterest's crawler by the address in its name (the word alone would
  // also match shoppers inside the Pinterest app). The edge (edge/src/index.js, CRAWLERS) holds the same list.
  htmlLimitedBots:
    /Googlebot|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|pinterest\.com\/bot/i,
  // The widths the browser may ask for are the widths Mission Control makes (320 to 1920). Next's own list (384, 750,
  // 828 and so on) made the loader round up a second time, so a thumbnail that needs 288 got the 640 file.
  images: { imageSizes: [320], deviceSizes: [640, 960, 1280, 1920] },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
