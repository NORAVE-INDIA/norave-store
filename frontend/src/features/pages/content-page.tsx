import { notFound } from "next/navigation";

import { RetryButton } from "@/components/layout/retry-button";
import { SectionList } from "@/components/sections/section-list";
import { JsonLd } from "@/components/shared/json-ld";
import { journalLabel } from "@/lib/api/collection-query";
import { loadPage } from "@/lib/api/pages-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, storyJsonLd } from "@/lib/seo/json-ld";
import { sectionPlaces } from "@/lib/sections/places";
import { V2_DRAW } from "@/v2/sections/draw";

import { StoryHead } from "./story-head";

/**
 * A page built in Mission Control, for today's store and the new one. The new store (`look` "v2") draws its own
 * sections and leaves the trending rail out: its rail is on the home page only (owner, 8 Dec 2026).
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
  const journal = page.story ? journalLabel(ready) : "";
  const story = storyJsonLd(page, ready?.brand.name ?? "", env.NEXT_PUBLIC_SITE_URL);
  // A story opens with its own title; only a hero or a titled reading page that comes first takes its place.
  const first = sections[0];
  const ownTitle = page.story ? !(first?.type === "hero" || (first?.type === "document" && first.heading.trim() !== "")) : sectionPlaces(sections).title === -1;
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(
          [{ name: "Home", path: "/" }, ...(page.story ? [{ name: journal, path: "/journal" }] : []), { name: page.title, path: `/pages/${page.slug}` }],
          env.NEXT_PUBLIC_SITE_URL,
        )}
      />
      {page.story ? (
        <>
          {story && ready ? <JsonLd data={story} /> : null}
          <StoryHead journal={journal} date={page.story.date} title={ownTitle ? page.title : null} beside={first?.type === "document"} />
        </>
      ) : ownTitle ? (
        <h1 className="sr-only">{page.title}</h1>
      ) : null}
      <SectionList sections={sections} page={page.slug} titled={ownTitle} notify={ready?.notify} draw={v2 ? V2_DRAW : undefined} />
    </>
  );
}
