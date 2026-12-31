import type { MetadataRoute } from "next";

import { searchAddress } from "@/lib/media-url";

/** Most pages the sitemap will ever walk, so a misbehaving cursor can never loop forever. */
const MAX_PAGES = 200;

type Page = { products: { slug: string; updated_at?: string; image?: { sources: { src: string; width: number }[] } | null }[]; next_cursor: string };

/**
 * Every live product slug, following the cursor page by page until the API says there is no more. When `images` is
 * given, each product's main photo (its largest size) is put in it by slug, for the sitemap.
 */
export async function collectSlugs(fetchPage: (cursor: string) => Promise<Page>, images?: Map<string, string>, changed?: Map<string, string>): Promise<string[]> {
  const slugs = new Set<string>();
  const seen = new Set<string>();
  let cursor = "";
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await fetchPage(cursor);
    for (const p of page.products) {
      slugs.add(p.slug);
      const largest = p.image?.sources.reduce<{ src: string; width: number } | null>((a, b) => (!a || b.width > a.width ? b : a), null);
      if (images && largest) images.set(p.slug, largest.src);
      if (changed && p.updated_at) changed.set(p.slug, p.updated_at);
    }
    if (!page.next_cursor || seen.has(page.next_cursor)) break;
    seen.add(page.next_cursor);
    cursor = page.next_cursor;
  }
  return [...slugs];
}

/**
 * The pages search engines should list: home, contact when it exists, the collections (the page of every collection
 * and each one), each live product, the Journal when it has a story and each published content page.
 */
export function buildSitemapEntries(input: {
  siteUrl: string;
  slugs: string[];
  hasContact: boolean;
  pageSlugs?: string[];
  collectionSlugs?: string[];
  /** A product's main photo by slug, listed with its page so image search finds it. */
  images?: Map<string, string>;
  /** When each product last changed, by slug, so search engines read changed pages again first. */
  changed?: Map<string, string>;
  /** The day a content page says it last changed, by slug. A page that says none is listed without a date. */
  pageChanged?: Map<string, string>;
  /** The newest story's day, when the Journal has one. */
  journal?: string;
  /** The men's Lookbook, when it has a look, and her four pages, once everyone may open them. */
  sidePaths?: string[];
  /** A story's cover by slug, listed with its page like a product's photo. */
  covers?: Map<string, string>;
}): MetadataRoute.Sitemap {
  const base = input.siteUrl.replace(/\/+$/, "");
  const urls = [`${base}/`];
  if (input.hasContact) urls.push(`${base}/contact`);
  const collections = input.collectionSlugs ?? [];
  if (collections.length > 0) urls.push(`${base}/collections`);
  for (const slug of collections) urls.push(`${base}/collections/${slug}`);
  if (input.slugs.length > 0) urls.push(`${base}/shop`);
  for (const path of input.sidePaths ?? []) urls.push(`${base}${path}`);
  const entries: MetadataRoute.Sitemap = urls.map((url) => ({ url }));
  for (const slug of input.slugs) {
    const image = input.images?.get(slug);
    const at = input.changed?.get(slug);
    entries.push({ url: `${base}/products/${slug}`, ...(at ? { lastModified: at } : {}), ...(image ? { images: [searchAddress(image, `${base}/`)] } : {}) });
  }
  if (input.journal) entries.push({ url: `${base}/journal`, lastModified: input.journal });
  for (const slug of input.pageSlugs ?? []) {
    const at = input.pageChanged?.get(slug);
    const cover = input.covers?.get(slug);
    entries.push({ url: `${base}/pages/${slug}`, ...(at ? { lastModified: at } : {}), ...(cover ? { images: [new URL(cover, `${base}/`).toString()] } : {}) });
  }
  return entries;
}
