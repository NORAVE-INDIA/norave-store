import { JsonLd } from "@/components/shared/json-ld";
import { herLabel } from "@/lib/api/collection-query";
import { env } from "@/lib/env";
import { FRAME_WORDS } from "@/lib/frame-words";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { HERS, SIDE_NAME } from "@/lib/side/side";
import { HerJournal } from "@/v2/women/journal/her-journal";
import { HER_NAMES, herMetadata, loadSiteOrNull } from "@/v2/women/meta";

export const generateMetadata = () => herMetadata("journal");

/** The women's stories, with the ones for everyone. */
export default async function WomenJournalPage() {
  const site = await loadSiteOrNull();
  const title = herLabel(site, HERS.journal, HER_NAMES.journal);
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: SIDE_NAME.women, path: HERS.home }, { name: title, path: HERS.journal }], env.NEXT_PUBLIC_SITE_URL)} />
      <HerJournal title={title} intro={(site?.frame ?? FRAME_WORDS).journal_intro} />
    </>
  );
}
