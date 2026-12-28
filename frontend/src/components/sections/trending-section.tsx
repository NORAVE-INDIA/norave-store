import { ClothingRail } from "@/components/sections/clothing-rail/clothing-rail";
import type { RailDress } from "@/components/sections/trending-rail/rail-head";
import { TrendingRail } from "@/components/sections/trending-rail/trending-rail";
import type { Trending } from "@/lib/api/trending";

/** The trending rail, switched on and styled in Mission Control: the 3D hanging rail (`hers` is the women's side's own) or the clothing rail. */
export function TrendingSection({ trending, dress, hers }: { trending: Trending | null; dress?: RailDress; hers?: boolean }) {
  if (!trending?.enabled || trending.items.length === 0) return null;
  // The mark lets visit counting tell a piece opened from the rail; the box itself takes no room.
  return (
    <div data-track-from="rail" className="contents">
      {trending.style === "clothing" ? <ClothingRail rail={trending} dress={dress} /> : <TrendingRail rail={trending} dress={dress} hers={hers} />}
    </div>
  );
}
