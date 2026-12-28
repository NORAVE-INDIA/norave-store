import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { HeadingRise } from "@/components/shared/heading-rise";
import { JsonLd } from "@/components/shared/json-ld";
import { journalLabel } from "@/lib/api/collection-query";
import { loadStories } from "@/lib/api/pages-load";
import type { Story } from "@/lib/api/sections";
import { loadSite } from "@/lib/api/site";
import { updatedLabel } from "@/lib/document";
import { env } from "@/lib/env";
import { FRAME_WORDS } from "@/lib/frame-words";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { hisSide } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { JOURNAL } from "./journal-look";
import { StoryGrid } from "./story-grid";

/** One story: its cover, its day, its title and the few words under it. */
function StoryTile({ page, priority }: { page: Story; priority: boolean }) {
  const { story } = page;
  const words = story.excerpt || page.seo.description;
  return (
    <li>
      <Link href={`/pages/${page.slug}`} className="group block outline-offset-4">
        <div className={cn("relative", JOURNAL.cover)}>
          {/* The link is named by its words, so the cover adds only what it shows. */}
          <Image
            src={story.image}
            alt={story.alt}
            fill
            priority={priority}
            unoptimized
            sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-[1400ms] ease-(--ease-soft) motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.04]"
            style={{ objectPosition: story.focus }}
          />
        </div>
        <p className="tracking-label mt-5 text-[0.7rem] uppercase text-muted-foreground tabular-nums">
          <time dateTime={story.date}>{updatedLabel(story.date)}</time>
        </p>
        <h2 className="font-luxe mt-3 text-2xl leading-snug font-normal text-balance text-ink sm:text-3xl">{page.title}</h2>
        {words ? <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-pretty text-muted-foreground">{words}</p> : null}
      </Link>
    </li>
  );
}

/** The Journal's stories, newest first, in the frame of whichever store the shopper sees. */
export async function JournalBody() {
  const site = await loadSite();
  const ready = site.state === "ready" ? site.site : null;
  // Once her side is open to everyone each Journal holds its own stories, and the ones for either.
  const result = await loadStories(hisSide(ready?.women.state ?? "off"));
  const label = journalLabel(ready);
  if (result.state === "unavailable") return <LoadFailed title="These stories could not load." />;
  // With no story there is no Journal (the proxy answers the 404 status first).
  if (result.stories.length === 0) notFound();
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: label, path: "/journal" }], env.NEXT_PUBLIC_SITE_URL)} />
      <section className={JOURNAL.page}>
        <HeadingRise as="h1" text={label} immediate className={JOURNAL.title} />
        <p className={JOURNAL.intro}>{(ready?.frame ?? FRAME_WORDS).journal_intro}</p>
        <StoryGrid className={JOURNAL.grid}>
          {result.stories.map((page, i) => (
            <StoryTile key={page.slug} page={page} priority={i < 2} />
          ))}
        </StoryGrid>
      </section>
    </>
  );
}
