import { LoadFailed } from "@/components/layout/load-failed";
import { HeadingRise } from "@/components/shared/heading-rise";
import { getLooks } from "@/lib/api/looks";
import { HERS } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { HER_TITLE, SeeAll } from "../kit";
import { HER_PAGE, HER_PAGE_TITLE } from "../page-look";
import { HerLook } from "./her-look";
import { isWide } from "./pins";

/** The page of every women's look, in Mission Control's order. With none the address is not found (the proxy answers first). */
export async function HerLookbook({ title }: { title: string }) {
  const looks = await getLooks("women");
  if (looks.length === 0) return <LoadFailed title="The Lookbook could not load." />;
  // Every second tall look turns round; a wide one is a page of its own and starts the turning again.
  const flips: boolean[] = [];
  for (const [i, l] of looks.entries()) flips.push(i > 0 && !isWide(l) && !isWide(looks[i - 1]) && !flips[i - 1]);
  return (
    <div className={cn(HER_PAGE, "gap-20 md:gap-32")}>
      <header className="text-center">
        <HeadingRise as="h1" immediate text={title} className={cn(HER_PAGE_TITLE, HER_TITLE)} />
        <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-balance text-foreground">Press a pearl to see the piece.</p>
      </header>
      {looks.map((l, i) => (
        <HerLook key={l.id} look={l} flip={flips[i]} priority={i === 0} festive={i === 0} />
      ))}
      <div className="flex justify-center">
        <SeeAll label="Shop every piece" href={HERS.shop} />
      </div>
    </div>
  );
}
