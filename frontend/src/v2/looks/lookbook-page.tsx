import type { ComponentType } from "react";

import { LoadFailed } from "@/components/layout/load-failed";
import { HeadingRise } from "@/components/shared/heading-rise";
import type { Look } from "@/lib/api/looks";
import { cn } from "@/lib/utils";

import { SeeAll } from "../women/kit";
import { HER_PAGE, HER_PAGE_TITLE } from "../women/page-look";
import type { LookProps } from "./look-story";
import { isWide } from "./pins";

type Props = { title: string; note: string; looks: Look[]; Look: ComponentType<LookProps>; /** the title's own type, after its size */ titleClass: string; shop: string };

/** The page of every look of one side, in Mission Control's order. With none the address is not found (the proxy answers first). */
export function LookbookPage({ title, note, looks, Look, titleClass, shop }: Props) {
  if (looks.length === 0) return <LoadFailed title="The Lookbook could not load." />;
  // Every second tall look turns round; a wide one is a page of its own and starts the turning again.
  const flips: boolean[] = [];
  for (const [i, l] of looks.entries()) flips.push(i > 0 && !isWide(l) && !isWide(looks[i - 1]) && !flips[i - 1]);
  return (
    <div className={cn(HER_PAGE, "gap-20 md:gap-32")}>
      <header className="text-center">
        <HeadingRise as="h1" immediate text={title} className={cn(HER_PAGE_TITLE, titleClass)} />
        <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-balance text-foreground">{note}</p>
      </header>
      {looks.map((l, i) => (
        <Look key={l.id} look={l} flip={flips[i]} priority={i === 0} festive={i === 0} />
      ))}
      <div className="flex justify-center">
        <SeeAll label="Shop every piece" href={shop} />
      </div>
    </div>
  );
}
