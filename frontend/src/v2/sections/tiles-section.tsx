import Link from "next/link";

import { ProductImage } from "@/components/shared/product-image";
import type { CollectionCard } from "@/lib/api/collections";
import type { SectionOf } from "@/lib/api/sections";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";
import { SectionHead } from "./section-head";

/** One column per category on a wide screen, up to four, two across on a phone; one or two sit narrower and centred. */
const WIDTH: Record<number, string> = { 1: "max-w-md", 2: "max-w-4xl" };
const COLUMNS: Record<number, string> = { 1: "grid-cols-1", 3: "md:grid-cols-3", 4: "md:grid-cols-4" };

const SIZES = "(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw";

/**
 * A rounded photo card for each category that has a cover, in the owner's order, its name light over a soft shade at
 * the foot (Phase 19d2). Nothing when no category has a cover.
 */
export function TilesSection({ section, collections }: { section: SectionOf<"tiles">; collections: CollectionCard[] }) {
  const shown = collections.filter((c) => c.cover);
  if (shown.length === 0) return null;
  const headingId = `${section.id}-heading`;
  const Name = section.heading ? "h3" : "h2";
  const n = Math.min(shown.length, 4);
  return (
    <section aria-labelledby={section.heading ? headingId : undefined} aria-label={section.heading ? undefined : "Categories"} data-track-from="tiles" className="container-page py-12 md:py-20">
      <div className={cn("mx-auto", WIDTH[n])}>
        {section.heading ? <SectionHead id={headingId} heading={section.heading} more={{ label: section.view_all || "Shop all", href: "/shop" }} /> : null}
        <ul className={cn("grid list-none grid-cols-2 gap-3 md:gap-5", COLUMNS[n])}>
          {shown.map((c) => (
            <li key={c.slug}>
              <Link
                href={`/collections/${c.slug}`}
                className="group on-photo relative isolate flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-card bg-surface shadow-lift outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
              >
                {c.cover ? (
                  <ProductImage
                    image={{ ...c.cover, alt: c.cover.alt || c.name }}
                    sizes={SIZES}
                    className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-700 ease-out motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.04]"
                  />
                ) : null}
                <div aria-hidden className="photo-scrim absolute inset-0 -z-10" />
                <div className="grid gap-1 p-4 md:p-5">
                  <Name className="font-display text-xl leading-tight text-balance sm:text-2xl">{c.name}</Name>
                  <p className={cn(LABEL, "opacity-85 tabular-nums")}>{c.count === 0 ? "Coming soon" : `${c.count} ${c.count === 1 ? "piece" : "pieces"}`}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {/* With no heading row the way to the shop sits under the tiles. */}
        {section.heading ? null : (
          <div className="mt-8 flex justify-center">
            <Link href="/shop" className={cn(LABEL, "inline-flex min-h-11 items-center rounded-full px-3 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
              {section.view_all || "Shop all"}
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
