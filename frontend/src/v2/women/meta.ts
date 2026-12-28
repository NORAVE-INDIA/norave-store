import type { Metadata } from "next";

import { herLabel } from "@/lib/api/collection-query";
import { getLooks } from "@/lib/api/looks";
import { loadStories } from "@/lib/api/pages-load";
import { loadSite, type Site } from "@/lib/api/site";
import { FRAME_WORDS } from "@/lib/frame-words";
import { plainDescription, shareImages, type ShareImage, socialMetadata } from "@/lib/seo/meta";
import { HERS } from "@/lib/side/side";

/** The words each page falls back on while her menu in Mission Control has no link to it. */
export const HER_NAMES = { shop: "Shop", lookbook: "Lookbook", journal: "Journal" } as const;

export async function loadSiteOrNull(): Promise<Site | null> {
  const result = await loadSite();
  return result.state === "ready" ? result.site : null;
}

/**
 * Search words and the shared card of one of her four pages. Her front page and shop have the words written for them in
 * Mission Control, the Lookbook its looks' own lines and the Journal its intro, so no two pages read the same.
 */
export async function herMetadata(page: keyof typeof HERS): Promise<Metadata> {
  const [site, looks, stories] = await Promise.all([loadSiteOrNull(), getLooks("women"), page === "journal" ? loadStories("women") : null]);
  const words = site?.women.description ?? "";
  const title = page === "home" ? site?.women.title || "Women" : `${herLabel(site, HERS[page], HER_NAMES[page])} for women`;
  const newest = stories?.state === "ready" ? stories.stories[0]?.story : undefined;
  const description = page === "journal" ? (site?.frame ?? FRAME_WORDS).journal_intro : (page === "lookbook" && plainDescription(looks.map((l) => l.line).join(" "))) || words;
  const images: ShareImage[] = newest ? [{ url: newest.image, alt: newest.alt }] : shareImages(looks.slice(0, 1).map((l) => l.image));
  const url = HERS[page];
  return { title, description: description || undefined, alternates: { canonical: url }, ...socialMetadata({ siteName: site?.brand.name ?? title, title, description, url, images }) };
}
