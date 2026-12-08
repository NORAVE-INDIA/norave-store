import { Lookbook, type LookbookLook } from "@/features/products/lookbook";
import type { Look } from "@/lib/api/looks";
import type { SectionOf } from "@/lib/api/sections";
import { cn } from "@/lib/utils";

import { LABEL, ROUND } from "../look";

/** The runway dressed for the new store: rounded stage, pieces and pin cards, spaced labels, round buttons, ink as foreground. */
export const V2_LOOKBOOK: LookbookLook = {
  frame: "container-page py-12 [--ink:var(--foreground)] md:py-20",
  label: LABEL,
  stage: "rounded-card",
  arrow: cn(ROUND, "disabled:opacity-30 disabled:active:scale-100"),
  piece: "rounded-inner",
  pin: "rounded-inner",
};

/** The runway of every look in the new store (Phase 19d2), each with pins for the pieces worn. Nothing when there are none. */
export function LookbookSection({ section, looks }: { section: SectionOf<"lookbook">; looks: Look[] }) {
  if (looks.length === 0) return null;
  return <Lookbook looks={looks} name={section.heading || "NORAVÉ"} heading={section.heading} look={V2_LOOKBOOK} />;
}
