import type { Metadata } from "next";
import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

import type { ProductImage } from "@/lib/api/products";
import type { Page } from "@/lib/api/sections";
import { throughStore } from "@/lib/media-url";

/** A meta description stops near this many characters, the length Google usually shows. */
const DESCRIPTION_MAX = 155;
/** The share picture size social sites like best. */
const SHARE_WIDTH = 1200;

function wordsOf(node: Nodes, out: string[]) {
  switch (node.type) {
    case "text":
    case "inlineCode":
      out.push(node.value);
      return;
    case "html":
      out.push(node.value.replace(/<[^>]*>/g, ""));
      return;
    case "break":
    case "thematicBreak":
      out.push(" ");
      return;
    case "image":
      out.push(node.alt ?? "");
      return;
    default:
      break;
  }
  if ("children" in node) {
    const block = node.type !== "emphasis" && node.type !== "strong" && node.type !== "link" && node.type !== "delete";
    for (const child of node.children) wordsOf(child, out);
    if (block) out.push(" ");
  }
}

/**
 * The Markdown description as plain words for a meta description: no markup,
 * one line, cut at a whole word within 155 characters with an ellipsis.
 */
export function plainDescription(markdown: string, max = DESCRIPTION_MAX): string {
  const out: string[] = [];
  wordsOf(fromMarkdown(markdown), out);
  const text = out.join("").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const room = text.slice(0, max); // leaves one character for the ellipsis
  const cut = text.charAt(max - 1) === " " ? room.trimEnd() : room.slice(0, room.lastIndexOf(" "));
  return `${(cut || room.slice(0, max - 1)).trimEnd()}…`;
}

export type ShareImage = { url: string; width?: number; height?: number; alt?: string };

/** The first product photo as a share picture: the size nearest 1200 wide (or the largest), with its alt. */
export function shareImages(images: ProductImage[]): ShareImage[] {
  const first = images[0];
  if (!first) return [];
  const sorted = [...first.sources].sort((a, b) => a.width - b.width);
  const pick = sorted.find((s) => s.width >= SHARE_WIDTH) ?? sorted[sorted.length - 1];
  return [
    {
      url: pick.src,
      width: pick.width,
      height: Math.round((pick.width * first.height) / first.width),
      ...(first.alt ? { alt: first.alt } : {}),
    },
  ];
}

/**
 * Open Graph and Twitter card for a page. Next replaces these objects whole
 * instead of merging, so every page builds the full set through here. `published` is a story's day, which makes it an article.
 * A `product` page names its own kind in its product tags (productTags), because Next has no such kind.
 */
export function socialMetadata(input: { siteName: string; title: string; description: string; url: string; images: ShareImage[]; published?: string; product?: boolean }): Pick<Metadata, "openGraph" | "twitter"> {
  const description = input.description || undefined;
  // A product's photo is told at the address its page shows it at (media-url.ts, searchAddress).
  const images = input.product ? input.images.map((i) => ({ ...i, url: throughStore(i.url) ?? i.url })) : input.images;
  return {
    openGraph: {
      siteName: input.siteName,
      locale: "en_IN",
      ...(input.product ? {} : input.published ? { type: "article" as const, publishedTime: input.published } : { type: "website" as const }),
      title: input.title,
      description,
      url: input.url,
      images: images.length ? images : undefined,
    },
    twitter: {
      card: images.length ? "summary_large_image" : "summary",
      title: input.title,
      description,
      images: images.length ? images.map(({ url, alt }) => ({ url, ...(alt ? { alt } : {}) })) : undefined,
    },
  };
}

/**
 * A product's title and description for search results and shared links: what the owner wrote for search in
 * Mission Control when there is one, else the product name and a plain text cut of its description.
 */
export function productSearch(product: { name: string; description: string; seo_title: string; seo_description: string }): {
  title: string;
  description: string;
} {
  return {
    title: product.seo_title.trim() || product.name,
    description: product.seo_description.trim() || plainDescription(product.description),
  };
}

/** A collection's title and description for search results and shared links, worked out the same way as a product's. */
export const collectionSearch = productSearch;

/**
 * The store's description for search results: what the owner wrote in Mission Control's Search results card,
 * else the home headline and text in plain words, so the home page is never listed without one.
 */
export function siteDescription(site: { seo: { description: string }; home: { headline: string; body: string } }): string {
  const headline = plainDescription(site.home.headline);
  const joined = site.home.body.trim() && headline && !/[.!?…]$/.test(headline) ? `${headline}.` : headline;
  return site.seo.description.trim() || plainDescription(`${joined}\n\n${site.home.body}`);
}

/** A list page's description: what it holds, then its collections by name as Mission Control has them. */
export const listDescription = (lead: string, collections: { name: string }[]): string =>
  plainDescription(collections.length ? `${lead}: ${collections.map((c) => c.name).join(", ")}.` : `${lead}.`);

/**
 * A content page's title and description for search results and shared links: what the owner wrote in the
 * page's search settings, else the page title and a story's excerpt or a plain text cut of the first text section.
 */
export function pageSearch(page: Pick<Page, "title" | "seo" | "sections"> & Partial<Pick<Page, "story">>): { title: string; description: string } {
  // The first words a shopper reads: a text section's body, or a document's (privacy, terms), headings and all.
  const firstText = page.sections.find((s) => s.type === "text" || s.type === "document");
  return {
    title: page.seo.title.trim() || page.title,
    description: page.seo.description.trim() || page.story?.excerpt || (firstText?.type === "text" || firstText?.type === "document" ? plainDescription(firstText.body) : ""),
  };
}

/**
 * The home page's search rule while the store is closed (R1, 24 Dec 2026). The layout keeps every page of a closed
 * store out of search, but Google drops a whole site whose every page says so, so while Opening soon the home page,
 * which carries the brand's data, stays listable. Back shortly is a short break, so it keeps the layout's rule.
 */
export function closedHomeRobots(state: string): Metadata["robots"] | undefined {
  return state === "coming_soon" ? { index: true, follow: true } : undefined;
}

