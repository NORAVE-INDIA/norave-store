import type { MetadataRoute } from "next";

/** Most pages the sitemap will ever walk, so a misbehaving cursor can never loop forever. */
const MAX_PAGES = 200;

type Page = { products: { slug: string }[]; next_cursor: string };

/** Every live product slug, following the cursor page by page until the API says there is no more. */
export async function collectSlugs(fetchPage: (cursor: string) => Promise<Page>): Promise<string[]> {
  const slugs = new Set<string>();
  const seen = new Set<string>();
  let cursor = "";
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await fetchPage(cursor);
    for (const p of page.products) slugs.add(p.slug);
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
}): MetadataRoute.Sitemap {
  const base = input.siteUrl.replace(/\/+$/, "");
  const urls = [`${base}/`];
  if (input.hasContact) urls.push(`${base}/contact`);
  const collections = input.collectionSlugs ?? [];
  if (collections.length > 0) urls.push(`${base}/collections`);
  for (const slug of collections) urls.push(`${base}/collections/${slug}`);
  if (input.slugs.length > 0) urls.push(`${base}/shop`);
  for (const slug of input.slugs) urls.push(`${base}/products/${slug}`);
  for (const slug of input.pageSlugs ?? []) urls.push(`${base}/pages/${slug}`);
  return urls.map((url) => ({ url }));
}
