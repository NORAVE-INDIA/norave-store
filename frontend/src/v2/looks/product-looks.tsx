import type { ComponentType } from "react";

import type { Look } from "@/lib/api/products";
import { HERS, HIS_LOOKBOOK, type Side } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { SectionHead } from "../sections/section-head";
import { HerHead } from "../women/kit";
import { HerLook } from "../women/looks/her-look";
import { HisLook } from "./his-look";
import type { LookProps } from "./look-story";

/** Two looks tell how a piece is worn; the Lookbook has the rest. */
const SHOWN = 2;

function Worn({ id, looks, Head, Look, href, className }: { id: string; looks: Look[]; Head: typeof SectionHead | typeof HerHead; Look: ComponentType<LookProps>; href: string; className?: string }) {
  if (looks.length === 0) return null;
  return (
    <section aria-labelledby={id} className={cn("container-page py-14 md:py-24", className)}>
      <Head id={id} heading="Worn in the Lookbook" more={{ label: "See every look", href }} />
      <div className="flex flex-col gap-20 md:gap-32">
        {looks.slice(0, SHOWN).map((look, i) => (
          <Look key={look.id} look={look} level="h3" flip={i % 2 === 1} />
        ))}
      </div>
    </section>
  );
}

/** The looks a piece is worn in, on its own page. A piece for everyone (no `side`) shows each side its own. */
export function ProductLooks({ looks, side }: { looks: Look[]; side: Side | null }) {
  return (
    <>
      <Worn id="worn-his" looks={looks.filter((l) => l.side !== "women")} Head={SectionHead} Look={HisLook} href={HIS_LOOKBOOK} className={side === "men" ? undefined : "women:hidden"} />
      <Worn id="worn-hers" looks={looks.filter((l) => l.side === "women")} Head={HerHead} Look={HerLook} href={HERS.lookbook} className={side === "women" ? undefined : "hidden women:block"} />
    </>
  );
}
