import type { TrendingItem } from "@/lib/api/trending";

import { HerCard } from "../her-card";

/** Her rail for a browser that cannot draw it in 3D: a row of her own cards, swiped sideways. */
export function RailStill({ items }: { items: TrendingItem[] }) {
  return (
    <ul className="container-page flex list-none snap-x snap-mandatory gap-3 overflow-x-auto pt-1 pb-8 md:gap-6">
      {items.map((it) => (
        <HerCard key={it.slug} card={it} className="w-44 shrink-0 snap-start md:w-64" />
      ))}
    </ul>
  );
}
