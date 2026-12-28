import { z } from "zod";

import { safeHref } from "@/lib/markdown";
import type { Side } from "@/lib/side/side";

/**
 * The sections of a page as the store API sends them (backend internal/pages). The API already cleans them; this
 * is the second check on this side, so a bad row can only ever lose itself, never the page or the store.
 */

/** A button. It must pass the same link rule as Markdown links, unchanged (no padding, no backslash tricks). */
const ctaSchema = z.object({ label: z.string().trim().min(1), href: z.string().refine((v) => safeHref(v) === v, { message: "Unsafe link" }) });

/** A button with a bad link is left off; the section stays (the same as the API does). */
const cta = ctaSchema.nullable().optional().catch(null).transform((c) => c ?? null);

/**
 * A picture from the media host (https, or the host's own scheme on a development machine), or a /media/ path on
 * the store. Read when called so tests and the server see the current setting.
 */
export function isMediaImage(img: string): boolean {
  if (/[\\\s]/.test(img)) return false;
  if (img.startsWith("/media/")) return !img.includes("..");
  const base = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "").trim();
  if (!base) return false;
  try {
    const b = new URL(base);
    if (b.protocol !== "https:" && b.protocol !== "http:") return false;
    const u = new URL(img);
    return u.protocol === b.protocol && u.host.toLowerCase() === b.host.toLowerCase() && !u.username && !u.password;
  } catch {
    return false;
  }
}

const mediaImage = z.string().refine(isMediaImage, { message: "Photos must come from the media library" });
const text = z.string().catch("").default("");
const focus = z
  .string()
  .regex(/^\d{1,3}% \d{1,3}%$/)
  .catch("50% 50%")
  .default("50% 50%");
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const id = z.string().min(1);

export const sectionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hero"), id, eyebrow: text, headline: z.string().trim().min(1), body: text, cta, hat: z.boolean().catch(false).default(false) }),
  z.object({ type: z.literal("band"), id }),
  // The words of the button; empty leaves the store's own.
  z.object({ type: z.literal("featured"), id, product_slug: slug, button_label: z.string().trim().max(30).catch("").default("") }),
  z.object({
    type: z.literal("products"),
    id,
    heading: text,
    layout: z.enum(["grid", "list"]).catch("grid").default("grid"),
    // How many pieces show here (the rest are on the shop page) and the words of the link to it.
    count: z.number().int().min(1).max(24).optional().catch(undefined),
    view_all: z.string().trim().max(30).catch("").default(""),
  }),
  z.object({ type: z.literal("lookbook"), id, heading: text }),
  z.object({ type: z.literal("tiles"), id, heading: text, view_all: z.string().trim().max(30).catch("").default("") }),
  // Notify me for every new batch: empty words fall back to the store's Notify me words.
  z.object({
    type: z.literal("signup"),
    id,
    heading: text,
    body: text,
    button_label: z.string().trim().max(30).catch("").default(""),
    // The offers box (step 15g): shown only when Mission Control switched it on; empty words are the store's own.
    offers: z.boolean().catch(false).default(false),
    offers_label: z.string().trim().max(120).catch("").default(""),
  }),
  z.object({ type: z.literal("trending"), id }),
  // The photo's eyebrow is not sent by the API; only the old home (legacy.ts) uses it.
  z.object({ type: z.literal("photo"), id, image: mediaImage, alt: text, focus, caption: text, eyebrow: text }),
  z.object({
    type: z.literal("text"),
    id,
    eyebrow: text,
    heading: text,
    body: z.string().trim().min(1),
    cta,
    align: z.enum(["left", "center"]).catch("left").default("left"),
  }),
  // One person (the partners on About): the name is needed; a portrait not from the media library is dropped and
  // the store shows the initials instead.
  z.object({
    type: z.literal("person"),
    id,
    heading: z.string().trim().min(1),
    eyebrow: text,
    body: text,
    image: z.string().refine(isMediaImage).catch("").default(""),
    alt: text,
    focus,
  }),
  // A long reading page (privacy, terms): a title, the day it last changed (YYYY-MM-DD, "" when not given) and Markdown with headings.
  z.object({
    type: z.literal("document"),
    id,
    heading: text,
    updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).catch("").default(""),
    body: z.string().trim().min(1),
  }),
  // The way to the women's side, on his front page only. The API sends it only while everyone may go there.
  z.object({ type: z.literal("door"), id, eyebrow: text, heading: text, button_label: z.string().trim().max(30).catch("").default(""), image: mediaImage.catch("").default(""), alt: text, focus }),
  // The newest stories of her Journal, on her front page.
  z.object({ type: z.literal("journal"), id, heading: text, view_all: z.string().trim().max(30).catch("").default("") }),
]);

export type Section = z.infer<typeof sectionSchema>;
export type SectionOf<T extends Section["type"]> = Extract<Section, { type: T }>;
export type SectionCta = z.infer<typeof ctaSchema>;

/** Each row on its own: a row that does not parse is dropped and the others stay in order. */
export function parseSections(raw: unknown): Section[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    const r = sectionSchema.safeParse(row);
    return r.success ? [r.data] : [];
  });
}

const sections = z.unknown().transform(parseSections);
const seo = z.object({ title: text, description: text }).catch({ title: "", description: "" }).default({ title: "", description: "" });

export const homeSchema = z.object({ sections });
export type HomeSections = z.infer<typeof homeSchema>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** A page's place on the Journal (R5). One that does not read well is null: the page stays, without being a story. */
const story = z
  .object({ date: day, excerpt: text, image: mediaImage, alt: text, focus, side: z.enum(["men", "women"]).nullish().catch(null).transform((v) => v ?? null) })
  .nullable().catch(null).default(null);

const pageHead = { id: z.string().min(1), slug: z.string().min(1), title: z.string().min(1), seo, story };

export const pageSchema = z.object({ ...pageHead, sections });
export type Page = z.infer<typeof pageSchema>;

/** `changed` is the last day the page says it changed, "" when it says none. */
const listRow = z.object({ ...pageHead, changed: day.or(z.literal("")).catch("").default("") });
export type PageSummary = z.infer<typeof listRow>;

/** The page list for menus and the sitemap. A bad row is dropped. */
export const pageListSchema = z.object({
  pages: z.unknown().transform((raw): PageSummary[] =>
    Array.isArray(raw)
      ? raw.flatMap((row) => {
          const r = listRow.safeParse(row);
          return r.success ? [r.data] : [];
        })
      : [],
  ),
});
export type PageList = z.infer<typeof pageListSchema>;

export type Story = PageSummary & { story: NonNullable<PageSummary["story"]> };

/** The Journal: the pages that are stories, newest first. Stories of one day keep Mission Control's order. A story for either side is in both. */
export function storiesOf(pages: PageSummary[], side?: Side): Story[] {
  return pages.filter((p): p is Story => Boolean(p.story) && (!side || !p.story?.side || p.story.side === side)).sort((a, b) => b.story.date.localeCompare(a.story.date));
}
