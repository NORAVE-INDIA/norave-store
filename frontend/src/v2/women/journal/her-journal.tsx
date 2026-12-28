import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { HeadingRise } from "@/components/shared/heading-rise";
import { loadStories } from "@/lib/api/pages-load";
import { cn } from "@/lib/utils";

import { HER_TITLE } from "../kit";
import { HER_PAGE, HER_PAGE_TITLE } from "../page-look";
import { JournalIndex, JournalLead } from "./journal-list";

/** Her Journal: the newest story as a cover, the rest as an index. With no story the address is not found (the proxy answers first). */
export async function HerJournal({ title, intro }: { title: string; intro: string }) {
  const result = await loadStories("women");
  if (result.state === "unavailable") return <LoadFailed title="These stories could not load." />;
  const [lead, ...rest] = result.stories;
  if (!lead) notFound();
  return (
    <div className={cn(HER_PAGE, "gap-10 md:gap-14")}>
      <header className="text-center">
        <HeadingRise as="h1" immediate text={title} className={cn(HER_PAGE_TITLE, HER_TITLE)} />
        {intro ? <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-balance text-foreground">{intro}</p> : null}
      </header>
      <JournalLead page={lead} priority />
      {rest.length > 0 ? (
        <div className="md:pt-14">
          <JournalIndex pages={rest} />
        </div>
      ) : null}
    </div>
  );
}
