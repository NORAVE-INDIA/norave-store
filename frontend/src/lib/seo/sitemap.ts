import type { MetadataRoute } from "next";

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
 * and each one), each live product and each published content page.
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
}): MetadataRoute.Sitemap {
  const base = input.siteUrl.replace(/\/+$/, "");
  const urls = [`${base}/`];
  if (input.hasContact) urls.push(`${base}/contact`);
  const collections = input.collectionSlugs ?? [];
  if (collections.length > 0) urls.push(`${base}/collections`);
  for (const slug of collections) urls.push(`${base}/collections/${slug}`);
  if (input.slugs.length > 0) urls.push(`${base}/shop`);
  const entries: MetadataRoute.Sitemap = urls.map((url) => ({ url }));
  for (const slug of input.slugs) {
    const image = input.images?.get(slug);
    const at = input.changed?.get(slug);
    entries.push({ url: `${base}/products/${slug}`, ...(at ? { lastModified: at } : {}), ...(image ? { images: [image] } : {}) });
  }
  for (const slug of input.pageSlugs ?? []) entries.push({ url: `${base}/pages/${slug}` });
  return entries;
}
