import type { Metadata } from "next";

import { JournalBody } from "@/features/pages/journal-body";
import { journalLabel } from "@/lib/api/collection-query";
import { loadStories } from "@/lib/api/pages-load";
import { loadSite } from "@/lib/api/site";
import { FRAME_WORDS } from "@/lib/frame-words";
import { socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata(): Promise<Metadata> {
  const [site, result] = await Promise.all([loadSite(), loadStories()]);
  const ready = site.state === "ready" ? site.site : null;
  const title = journalLabel(ready);
  const description = (ready?.frame ?? FRAME_WORDS).journal_intro;
  // Shared with the newest story's cover.
  const newest = result.state === "ready" ? result.stories[0]?.story : undefined;
  return {
    title,
    description,
    alternates: { canonical: "/journal" },
    ...socialMetadata({ siteName: ready?.brand.name ?? title, title, description, url: "/journal", images: newest ? [{ url: newest.image, alt: newest.alt }] : [] }),
  };
}

/** The Journal: the pages marked as stories in Mission Control. */
export default function JournalPage() {
  return <JournalBody />;
}
