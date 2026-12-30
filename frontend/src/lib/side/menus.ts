import { getLooks } from "@/lib/api/looks";
import { loadStories } from "@/lib/api/pages-load";
import type { Site, SiteLink } from "@/lib/api/site";

import { HERS, HIS_LOOKBOOK } from "./side";

/** Her menu without the pages that have nothing on them yet: those answer page not found (lib/seo/missing-page.ts). */
async function herMenu(nav: SiteLink[]): Promise<SiteLink[]> {
  const [looks, journal] = await Promise.all([getLooks("women"), loadStories("women")]);
  const noStories = journal.state === "ready" && journal.stories.length === 0;
  return nav.filter((l) => !(l.href === HERS.lookbook && looks.length === 0) && !(l.href === HERS.journal && noStories));
}

/** The site with no way to an empty page in either menu or in the footer. */
export async function withOpenMenus(site: Site, v2: boolean): Promise<Site> {
  const women = v2 && site.women.state !== "off" ? { ...site.women, nav: await herMenu(site.women.nav) } : site.women;
  // His Lookbook lives in the new store only.
  if (v2 && (await getLooks("men")).length > 0) return { ...site, women };
  const open = (l: SiteLink) => l.href !== HIS_LOOKBOOK;
  return { ...site, women, nav: site.nav.filter(open), footer: { ...site.footer, columns: site.footer.columns.map((c) => ({ ...c, links: c.links.filter(open) })) } };
}
