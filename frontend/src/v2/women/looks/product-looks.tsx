import type { Look } from "@/lib/api/products";
import { HERS } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { HerHead } from "../kit";
import { HerLook } from "./her-look";

/** Two looks tell how a piece is worn; the Lookbook has the rest. */
const SHOWN = 2;

/** The women's looks a piece is worn in, on its own page. A piece for everyone shows them on her side only (`hers` says it is a women's piece). */
export function ProductLooks({ looks, hers }: { looks: Look[]; hers: boolean }) {
  return (
    <section aria-labelledby="worn-heading" className={cn("container-page py-14 md:py-24", !hers && "hidden women:block")}>
      <HerHead id="worn-heading" heading="Worn in the Lookbook" more={{ label: "See every look", href: HERS.lookbook }} />
      <div className="flex flex-col gap-20 md:gap-32">
        {looks.slice(0, SHOWN).map((look, i) => (
          <HerLook key={look.id} look={look} level="h3" flip={i % 2 === 1} />
        ))}
      </div>
    </section>
  );
}
