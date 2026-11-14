import type { NextConfig } from "next";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

const nextConfig: NextConfig = {
  // Small self contained server for the Docker image (Cloud Run).
  output: "standalone",
  // Local development only: lets a phone on the same Wi-Fi (192.168.x.x) open the dev site and run it.
  // Without this the dev server refuses the page's scripts from that address and nothing responds to taps.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
  // The Next.js "N" badge sits over the bottom left corner on phones (over the theme button).
  devIndicators: false,
  // Googlebot gets the title, description and share tags inside <head>, where Google reads them. Next.js streams
  // them into the body for Googlebot (it runs JavaScript); every other crawler on Next's own list already gets
  // them in <head>, and shoppers keep the faster streamed page.
  htmlLimitedBots: new RegExp(`${HTML_LIMITED_BOT_UA_RE.source}|Googlebot`, "i"),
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
