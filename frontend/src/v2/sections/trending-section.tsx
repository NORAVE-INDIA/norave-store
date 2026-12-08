import type { RailDress } from "@/components/sections/trending-rail/rail-head";
import { TrendingSection as Today } from "@/components/sections/trending-section";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";

/**
 * The rail's frame in the new store: the small line and heading set left like every other section's heading, and the
 * piece in the middle marked in the highlight, as the category rings mark where the shopper is. The pieces slide in
 * along the rod from the right the first time the rail comes into view (owner, 8 Dec 2026).
 */
export const V2_RAIL: RailDress = {
  head: "container-page mb-6 flex flex-col gap-2 md:mb-10",
  eyebrow: cn(LABEL, "text-muted-foreground"),
  heading: "text-[clamp(1.75rem,3.2vw,2.75rem)] font-luxe font-light leading-none text-balance text-foreground",
  dot: "bg-highlight-fill",
  slideIn: true,
};

/** The trending rail in the new store (Phase 19d2): today's rails, scenes and physics kept, in the new frame. */
export function TrendingSection(props: Parameters<typeof Today>[0]) {
  return <Today {...props} dress={V2_RAIL} />;
}
