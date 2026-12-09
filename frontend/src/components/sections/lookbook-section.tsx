import { Lookbook, type LookbookDress } from "@/features/products/lookbook";
import type { Look } from "@/lib/api/looks";
import type { SectionOf } from "@/lib/api/sections";

/** The runway of every look shown in Mission Control, each with pins for the pieces worn. Nothing when there are none. */
export function LookbookSection({ section, looks, dress, lead = false }: { section: SectionOf<"lookbook">; looks: Look[]; dress?: LookbookDress; lead?: boolean }) {
  if (looks.length === 0) return null;
  return <Lookbook looks={looks} name={section.heading || "NORAVÉ"} heading={section.heading} dress={dress} lead={lead} />;
}
