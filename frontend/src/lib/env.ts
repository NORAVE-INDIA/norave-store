import { z } from "zod";

/**
 * Server side settings, read once. API_URL_INTERNAL is how the website's
 * server reaches the store API; NEXT_PUBLIC_API_URL is for the browser.
 */
const schema = z.object({
  API_URL_INTERNAL: z.url().default("http://localhost:8100"),
  NEXT_PUBLIC_API_URL: z.url().default("http://localhost:8100"),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3100"),
  // Server only. Sent to the store API so its origin lock lets us in.
  ORIGIN_SECRET: z.string().optional(),
});

export const env = schema.parse({
  API_URL_INTERNAL: process.env.API_URL_INTERNAL || undefined,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || undefined,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  ORIGIN_SECRET: process.env.ORIGIN_SECRET || undefined,
});
