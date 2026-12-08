import { LookbookSection as Today } from "@/components/sections/lookbook-section";
import type { LookbookDress } from "@/features/products/lookbook";
import { cn } from "@/lib/utils";

import { LABEL, ROUND, V2_INK } from "../look";

/** The runway dressed for the new store: rounded stage, pieces and pin cards, spaced labels, round buttons, ink as foreground. */
export const V2_LOOKBOOK: LookbookDress = {
  frame: cn("container-page py-12 md:py-20", V2_INK),
  label: LABEL,
  stage: "rounded-card",
  arrow: cn(ROUND, "disabled:opacity-30 disabled:active:scale-100"),
  piece: "rounded-inner",
  pin: "rounded-inner",
};

/** The runway of every look in the new store (Phase 19d2): today's section in the new dress. */
export function LookbookSection(props: Parameters<typeof Today>[0]) {
  return <Today {...props} dress={V2_LOOKBOOK} />;
}
