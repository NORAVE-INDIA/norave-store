import { getLooks } from "@/lib/api/looks";
import { loadStories } from "@/lib/api/pages-load";
import type { SiteLink } from "@/lib/api/site";

import { HERS } from "./side";

/** Her menu without the pages that have nothing on them yet: those answer page not found (lib/seo/missing-page.ts). */
export async function herMenu(nav: SiteLink[]): Promise<SiteLink[]> {
  const [looks, journal] = await Promise.all([getLooks("women"), loadStories("women")]);
  const noStories = journal.state === "ready" && journal.stories.length === 0;
  return nav.filter((l) => !(l.href === HERS.lookbook && looks.length === 0) && !(l.href === HERS.journal && noStories));
}
