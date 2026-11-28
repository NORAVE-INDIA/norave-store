import { HeadingRise } from "@/components/shared/heading-rise";
import { ViewAllLink } from "@/components/shared/view-all-link";
import { CollectionTile } from "@/features/collections/collection-tile";
import type { CollectionCard } from "@/lib/api/collections";
import type { SectionOf } from "@/lib/api/sections";

/**
 * A photo tile for each category on the store that has a cover, in the owner's order, and a link to the shop page
 * under them (a fifth tile would leave a gap in the grid). Nothing when no category has a cover.
 */
export function TilesSection({ section, collections }: { section: SectionOf<"tiles">; collections: CollectionCard[] }) {
  const shown = collections.filter((c) => c.cover);
  if (shown.length === 0) return null;
  const headingId = `${section.id}-heading`;
  return (
    <section aria-labelledby={section.heading ? headingId : undefined} aria-label={section.heading ? undefined : "Categories"} data-track-from="tiles" className="container-page py-16 md:py-24">
      {section.heading ? (
        <HeadingRise as="h2" id={headingId} text={section.heading} className="mb-10 text-center font-luxe text-[clamp(1.75rem,3.6vw,3rem)] leading-tight font-light text-balance text-ink md:mb-14" />
      ) : null}
      <ul className="grid list-none grid-cols-2 gap-x-4 gap-y-10 md:gap-x-6 lg:grid-cols-4 lg:gap-x-8">
        {shown.map((c) => (
          <CollectionTile key={c.slug} collection={c} level={section.heading ? "h3" : "h2"} />
        ))}
      </ul>
      <ViewAllLink label={section.view_all || "Shop all"} />
    </section>
  );
}
