import { notFound } from "next/navigation";

import { RetryButton } from "@/components/layout/retry-button";
import { SectionList } from "@/components/sections/section-list";
import { JsonLd } from "@/components/shared/json-ld";
import { herLabel, journalLabel } from "@/lib/api/collection-query";
import { loadPage, loadStories } from "@/lib/api/pages-load";
import type { Page, Story } from "@/lib/api/sections";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, storyJsonLd } from "@/lib/seo/json-ld";
import { sectionPlaces } from "@/lib/sections/places";
import { CountSide, PageSide } from "@/lib/side/page-side";
import { HERS, hisSide, SIDE_NAME } from "@/lib/side/side";
import { V2_DRAW } from "@/v2/sections/draw";
import { HER_DRAW } from "@/v2/women/home-sections";
import { HerStory } from "@/v2/women/journal/her-story";

import { StoryArticle } from "./story-article";

const isStory = (page: Page): page is Page & { story: NonNullable<Page["story"]> } => Boolean(page.story);

/** The story to read after this one: the next older, and after the oldest the newest again. Null when it is the only one. */
export function nextStory(slug: string, stories: Story[]): Story | null {
  const next = stories[(stories.findIndex((s) => s.slug === slug) + 1) % stories.length];
  return next && next.slug !== slug ? next : null;
}

/**
 * A page built in Mission Control, for today's store and the new one. The new store (`look` "v2") draws its own
 * sections and leaves the trending rail out: its rail is on the home page only (owner, 8 Dec 2026). A women's story opens
 * on her side, once that is open.
 */
export async function contentPage(slug: string, look: "today" | "v2") {
  const v2 = look === "v2";
  const [result, site] = await Promise.all([loadPage(slug), loadSite()]);
  // A hidden or unknown page is a real 404 with the header and footer (the proxy answers the status first).
  if (result.state === "missing") notFound();
  if (result.state === "unavailable") {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-ink">This page could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  const { page } = result;
  const sections = v2 ? page.sections.filter((s) => s.type !== "trending") : page.sections;
  const ready = site.state === "ready" ? site.site : null;
  const draw = v2 ? V2_DRAW : undefined;
  const trail = (steps: { name: string; path: string }[]) => (
    <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, ...steps, { name: page.title, path: `/pages/${page.slug}` }], env.NEXT_PUBLIC_SITE_URL)} />
  );
  if (isStory(page)) {
    const state = ready?.women.state ?? "off";
    const hers = v2 && state !== "off" && page.story.side === "women";
    const journal = hers ? herLabel(ready, HERS.journal, "Journal") : journalLabel(ready);
    const post = storyJsonLd(page, ready?.brand.name ?? "", env.NEXT_PUBLIC_SITE_URL);
    const all = await loadStories(hers ? "women" : hisSide(state));
    const story = { page, sections, journal, next: all.state === "ready" ? nextStory(page.slug, all.stories) : null, notify: ready?.notify };
    return (
      <>
        {trail(hers ? [{ name: SIDE_NAME.women, path: HERS.home }, { name: journal, path: HERS.journal }] : [{ name: journal, path: "/journal" }])}
        {post && ready ? <JsonLd data={post} /> : null}
        {hers ? (
          <>
            <PageSide side="women" />
            <HerStory {...story} draw={HER_DRAW} />
          </>
        ) : (
          <>
            {page.story.side === "men" ? <CountSide side="men" /> : null}
            <StoryArticle {...story} draw={draw} />
          </>
        )}
      </>
    );
  }
  const ownTitle = sectionPlaces(sections).title === -1;
  return (
    <>
      {trail([])}
      {ownTitle ? <h1 className="sr-only">{page.title}</h1> : null}
      <SectionList sections={sections} page={page.slug} titled={ownTitle} notify={ready?.notify} draw={draw} />
    </>
  );
}
