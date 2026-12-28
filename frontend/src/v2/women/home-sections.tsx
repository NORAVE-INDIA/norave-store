import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { DEFAULT_SHOWN } from "@/components/sections/products-section";
import type { SectionDraw } from "@/components/sections/section-list";
import type { RailDress } from "@/components/sections/trending-rail/rail-head";
import { TrendingSection } from "@/components/sections/trending-section";
import { ProductImage } from "@/components/shared/product-image";
import { CARD_SIZES } from "@/features/products/product-card";
import { getLooks, type Look } from "@/lib/api/looks";
import type { ProductCard } from "@/lib/api/products";
import type { SectionOf, Story } from "@/lib/api/sections";
import type { Trending } from "@/lib/api/trending";
import { HERS } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";
import { V2_DRAW } from "../sections/draw";
import { HerCard } from "./her-card";
import { JournalIndex, JournalLead } from "./journal/journal-list";
import { HER_ARROW, HER_ZOOM, HerHead } from "./kit";
import { HerLook } from "./looks/her-look";
import { isWide } from "./looks/pins";
import { DipBow } from "./season/trim";

const SECTION = "container-page py-14 md:py-24";
/** Every second column hangs a little lower, like pieces on a rail. */
const LOW = "lg:translate-y-14";

const HER_RAIL: RailDress = {
  head: "container-page mb-2 text-center md:mb-4",
  eyebrow: cn(LABEL, "mb-2 text-muted-foreground"),
  heading: "font-luxe text-[clamp(2.25rem,4.6vw,4rem)] font-light italic leading-none text-balance text-foreground",
  dot: "bg-foreground",
};

/** Her rail: the pieces starred for the women's side, in pearl frames tied with satin. */
function HerTrending({ trending }: { trending: Trending | null }) {
  return <TrendingSection trending={trending} dress={HER_RAIL} hers />;
}

/** The way from the shop to the Lookbook, the size of one card. */
function WornTile({ look, className }: { look: Look; className: string }) {
  return (
    <li className={cn("group relative drop-shadow-(--her-shadow) has-focus-visible:[filter:var(--her-focus)]", className)}>
      <Link href={HERS.lookbook} className="relative block h-full min-h-72 overflow-hidden bg-surface outline-none [clip-path:url(#her-curve)]">
        {/* The link says where it leads, so the photo adds nothing aloud. */}
        <ProductImage image={{ ...look.image, alt: "" }} sizes={CARD_SIZES} className={cn("absolute inset-0 size-full object-cover [@media(hover:hover)]:group-hover:scale-[1.035]", HER_ZOOM)} />
        <span className="absolute inset-x-3 bottom-3 flex min-h-12 items-center justify-center gap-2 rounded-full bg-(--plate-solid) px-2 text-center text-sm font-medium whitespace-nowrap text-foreground">
          See them worn
          <ArrowRight aria-hidden strokeWidth={1.75} className={HER_ARROW} />
        </span>
      </Link>
      <DipBow />
    </li>
  );
}

/** The women's shop on her front page, in her own cards, ending in the way to the Lookbook. */
async function HerProducts({ section, products, fullPage = false }: { section: SectionOf<"products">; products: ProductCard[]; fullPage?: boolean }) {
  if (products.length === 0) return null;
  // The last tall look, as the first one is on the page already.
  const worn = (await getLooks("women")).filter((l) => l.kind === "scene" && !isWide(l)).at(-1);
  const shown = products.slice(0, section.count ?? DEFAULT_SHOWN);
  // The way to the Lookbook takes the last place of a full row, never a row of its own.
  if (worn && shown.length % 4 === 0) shown.pop();
  const leftOut = shown.length < products.length || fullPage;
  const id = `${section.id}-heading`;
  return (
    <section aria-labelledby={id} className={SECTION}>
      <HerHead id={id} heading={section.heading?.trim() || "Shop women"} more={leftOut ? { label: section.view_all || "Shop every piece", href: HERS.shop } : null} />
      <ul className="grid list-none grid-cols-2 gap-x-3 gap-y-5 md:gap-x-6 md:gap-y-10 lg:grid-cols-4 lg:pb-14">
        {shown.map((card, i) => (
          <HerCard key={card.slug} card={card} className={i % 2 ? LOW : undefined} />
        ))}
        {worn ? <WornTile look={worn} className={shown.length % 2 ? LOW : ""} /> : null}
      </ul>
    </section>
  );
}

/** The first look of her Lookbook, told whole, and the way to the rest. */
function HerLookbookSection({ section, looks }: { section: SectionOf<"lookbook">; looks: Look[] }) {
  if (looks.length === 0) return null;
  const id = `${section.id}-heading`;
  return (
    <section aria-labelledby={id} className={SECTION}>
      <HerHead id={id} heading={section.heading || "The Lookbook"} more={looks.length > 1 ? { label: `See all ${looks.length} looks`, href: HERS.lookbook } : null} />
      <HerLook look={looks[0]} level="h3" festive />
    </section>
  );
}

/** Her newest story as a cover and the next two under it. */
function HerJournalSection({ section, stories }: { section: SectionOf<"journal">; stories: Story[] }) {
  const [lead, ...rest] = stories;
  if (!lead) return null;
  const id = `${section.id}-heading`;
  return (
    <section aria-labelledby={id} className={SECTION}>
      <HerHead id={id} heading={section.heading || "The Journal"} more={{ label: section.view_all || "Read every story", href: HERS.journal }} />
      <JournalLead page={lead} level="h3" />
      {rest.length > 0 ? (
        <div className="mt-6 md:mt-24">
          <JournalIndex pages={rest.slice(0, 2)} level="h3" />
        </div>
      ) : null}
    </section>
  );
}

/** Her front page's sections: her own rail, shop, Lookbook and Journal, and the store's own for the rest. The door is his page's. */
export const HER_DRAW: SectionDraw = { ...V2_DRAW, door: undefined, trending: HerTrending, products: HerProducts, lookbook: HerLookbookSection, journal: HerJournalSection };
