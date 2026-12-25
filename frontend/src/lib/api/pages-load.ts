import { cacheLife, cacheTag } from "next/cache";

import { ApiError, apiGet } from "./client";
import { homeSchema, pageListSchema, pageSchema, storiesOf, type Page, type PageSummary, type Section, type Story } from "./sections";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEEP = { stale: 60, revalidate: 60, expire: 3600 } as const;
const DROP = { stale: 0, revalidate: 0, expire: 0 } as const;

/**
 * The home page's sections, cached for a minute and tagged "site" like loadSite so a publish refreshes them. An
 * empty list means none are published (or the API is down, which is never kept): the home page then shows the
 * old home, see lib/sections/legacy.ts.
 */
export async function loadHome(): Promise<Section[]> {
  "use cache";
  cacheTag("site");
  try {
    const { sections } = await apiGet("/v1/home", homeSchema);
    cacheLife(KEEP);
    return sections;
  } catch {
    cacheLife(DROP);
    return [];
  }
}

export type PageResult = { state: "ready"; page: Page } | { state: "missing" } | { state: "unavailable" };

/** One content page: found, truly missing (only a 404 counts), or the service is down (never cached). */
export async function loadPage(slug: string): Promise<PageResult> {
  "use cache";
  cacheTag("site");
  if (!SLUG.test(slug)) {
    cacheLife(KEEP);
    return { state: "missing" };
  }
  try {
    const page = await apiGet(`/v1/pages/${slug}`, pageSchema);
    cacheLife(KEEP);
    return { state: "ready", page };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && e.code === "PAGE_NOT_FOUND") {
      cacheLife(KEEP);
      return { state: "missing" };
    }
    cacheLife(DROP);
    return { state: "unavailable" };
  }
}

/** The published pages, for menus and the sitemap. Empty on failure, which is never kept. */
export async function loadPageList(): Promise<PageSummary[]> {
  "use cache";
  cacheTag("site");
  try {
    const { pages } = await apiGet("/v1/pages", pageListSchema);
    cacheLife(KEEP);
    return pages;
  } catch {
    cacheLife(DROP);
    return [];
  }
}

export type StoriesResult = { state: "ready"; stories: Story[] } | { state: "unavailable" };

/** The Journal's stories, newest first. An outage says so and is never kept, so it is never taken for an empty Journal. */
export async function loadStories(): Promise<StoriesResult> {
  "use cache";
  cacheTag("site");
  try {
    const { pages } = await apiGet("/v1/pages", pageListSchema);
    cacheLife(KEEP);
    return { state: "ready", stories: storiesOf(pages) };
  } catch {
    cacheLife(DROP);
    return { state: "unavailable" };
  }
}
