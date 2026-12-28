import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { APP_WORD_MAX, APP_WORDS, type AppWords } from "@/lib/app-words";
import { CONTACT_QUESTIONS } from "@/lib/contact-questions";
import { CHECKOUT_WORDS, type CheckoutWords } from "@/lib/checkout-words";
import { FRAME_WORDS, frameWordMax, type FrameWords } from "@/lib/frame-words";
import { NOTIFY_DEFAULTS, type NotifyWords } from "@/lib/notify-defaults";
import { UNSUBSCRIBE_WORDS, type UnsubscribeWords } from "@/lib/unsubscribe";

import { ApiError, apiGet } from "./client";
import { seasonSchema } from "./season";

/** A group of words from Mission Control: each missing, empty or odd one is the store's own default; max cuts a long one. */
const wordsOr = <T extends Record<string, string>>(defaults: T, max: (key: string) => number = () => Infinity) =>
  z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((c) =>
      Object.fromEntries(
        Object.entries(defaults).map(([k, d]) => {
          const v = c?.[k];
          return [k, (typeof v === "string" ? v.trim().slice(0, max(k)).trim() : "") || d];
        }),
      ) as T,
    );

/** Internal paths start with one slash; outside links must be https. */
const href = z.string().refine((v) => (v.startsWith("/") && !v.startsWith("//")) || v.startsWith("https://"), {
  message: "Links must be a site path or an https address",
});

const link = z.object({ label: z.string().min(1), href });

export const siteSchema = z.object({
  brand: z.object({ name: z.string().min(1), tagline: z.string() }),
  announcement: z.object({ text: z.string().min(1), href: href.optional() }).nullable(),
  nav: z.array(link),
  footer: z.object({
    columns: z.array(z.object({ title: z.string(), links: z.array(link) })),
    social: z.array(z.object({ network: z.string(), label: z.string(), href })),
    note: z.string(),
  }),
  // Customer care and the common questions, for the contact page. The email is empty until Mission Control publishes
  // it; questions never written there are the store's own, and an emptied list shows none.
  contact: z
    .object({
      email: z.string(),
      phone: z.string(),
      hours: z.string(),
      questions: z
        .array(z.object({ question: z.string(), answer: z.string() }))
        .nullish()
        .transform((q) => q ?? CONTACT_QUESTIONS),
    })
    .default({ email: "", phone: "", hours: "", questions: CONTACT_QUESTIONS }),
  // The heading and body fonts picked in Mission Control, by key (lib/fonts.ts). Empty means the house fonts.
  fonts: z.object({ heading: z.string(), body: z.string() }).default({ heading: "", body: "" }),
  // The greys picked in Mission Control, by key (lib/greys.ts). Empty or unknown means today's neutral greys.
  // The greys, and the new store's highlight (Phase 19b): red unless Mission Control picks the ink.
  theme: z.object({ greys: z.string(), accent: z.enum(["red", "ink"]).catch("red") }).default({ greys: "", accent: "red" }),
  // The first visit's notice words from Mission Control. Empty means the store's own plain words.
  notice: z
    .object({ text: z.string().default(""), allow: z.string().default(""), day: z.string().default("") })
    .default({ text: "", allow: "", day: "" }),
  // The Notify me words: the button, the line on how the details are used (Markdown) and the thank you line, and the
  // same three for a sold out size. Any missing or empty one is the store's own plain words.
  notify: wordsOr<NotifyWords>(NOTIFY_DEFAULTS),
  // The checkout words: the line under the title, the three reassurances beside Pay (lines in Markdown) and the
  // closing line. Any missing or empty one is the store's own words.
  checkout: wordsOr<CheckoutWords>(CHECKOUT_WORDS),
  // The unsubscribe page's words (Phase 15). Any missing or empty one is the store's own words.
  unsubscribe: wordsOr<UnsubscribeWords>(UNSUBSCRIBE_WORDS),
  // The new store frame's words (Phase 19c): the dock's spoken names, the search button and bar, and the home page's
  // three promises (19d).
  frame: wordsOr<FrameWords>(FRAME_WORDS, frameWordMax),
  // The Home Screen app card: off unless Mission Control says on, and each missing or empty word is the store's own.
  app: z
    .object({ on: z.boolean().catch(false), words: wordsOr<AppWords>(APP_WORDS, () => APP_WORD_MAX).catch(APP_WORDS) })
    .nullish()
    .catch(null)
    .transform((a) => a ?? { on: false, words: APP_WORDS as AppWords }),
  // The Christmas and New Year look. The everyday store unless Mission Control says otherwise.
  season: seasonSchema,
  // The women's side (WOMENS-STORE-PLAN.md): closed unless Mission Control says otherwise. A bad menu row is dropped,
  // never the whole menu; no title or description means the house's own.
  women: z
    .object({
      state: z.enum(["off", "team", "everyone"]).catch("off"),
      wall: z.enum(["moving", "still"]).catch("moving"),
      nav: z.array(z.unknown()).catch([]).transform((rows) => rows.flatMap((r) => link.safeParse(r).data ?? [])),
      title: z.string().catch(""),
      description: z.string().catch(""),
    })
    .nullish()
    .catch(null)
    .transform((w) => w ?? { state: "off" as const, wall: "moving" as const, nav: [], title: "", description: "" }),
  // Whether shoppers see the store, and the page shown on every address while it is not open. Empty means open.
  mode: z
    .object({ state: z.string(), title: z.string(), body: z.string() })
    .default({ state: "open", title: "", body: "" })
    // Anything but the two closed states is open, so an old site with no state never hides the store.
    .transform((m) => ({ ...m, state: m.state === "coming_soon" || m.state === "maintenance" ? m.state : "open" })),
  // The store design switch (Phase 19a, read by proxy.ts too). Anything else, an old site included, is today's store.
  design: z.enum(["current", "team", "everyone"]).catch("current"),
  // Old store addresses and where they now lead (used by proxy.ts). A bad row is dropped, never the whole store.
  redirects: z
    .array(z.unknown())
    .default([])
    .transform((list) => list.filter((r): r is { from: string; to: string } => z.object({ from: z.string(), to: href }).safeParse(r).success)),
  home: z.object({
    eyebrow: z.string(),
    // May be empty: a home made only of sections leaves the old opening words blank.
    headline: z.string(),
    body: z.string(),
    cta: link.nullable(),
    // The opening photograph, chosen in Mission Control's media library. Optional.
    hero: z.object({ image: z.url(), alt: z.string(), focus: z.string().optional() }).optional(),
  }),
  seo: z.object({ title: z.string(), title_template: z.string(), description: z.string(), ai_training_off: z.boolean().default(false), feed_off: z.boolean().default(false) }),
  preview: z.boolean(),
});

export type Site = z.infer<typeof siteSchema>;
export type SiteLink = z.infer<typeof link>;

/** Result of loading the site: the content, or why it is not available. */
export type SiteResult =
  | { state: "ready"; site: Site }
  | { state: "unpublished" }
  | { state: "unavailable"; requestId?: string };

/**
 * Cached for a minute and tagged "site", so a publish in Mission Control can
 * refresh it at once (from S5c). An outage gets a zero lifetime instead: it is
 * never kept, never baked into a prebuilt page, and the next visit asks again.
 */
export async function loadSite(): Promise<SiteResult> {
  "use cache";
  cacheTag("site");
  try {
    const site = await apiGet("/v1/site", siteSchema);
    // "minutes" (reused for 5 minutes, refreshed after 1): under 5 minutes Next leaves it out of each page's instant
    // shell, which holds back the page title on every page. A publish still refreshes it at once through its tag.
    cacheLife("minutes");
    return { state: "ready", site };
  } catch (e) {
    if (e instanceof ApiError && e.code === "SITE_NOT_PUBLISHED") {
      cacheLife("minutes");
      return { state: "unpublished" };
    }
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return { state: "unavailable", requestId: e instanceof ApiError ? e.requestId : undefined };
  }
}
