import { LookbookSection as Today } from "@/components/sections/lookbook-section";
import type { LookbookDress } from "@/features/products/lookbook";
import { getLooks } from "@/lib/api/looks";
import { HIS_LOOKBOOK } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { LABEL, ROUND, V2_INK } from "../look";
import { HisLook } from "../looks/his-look";
import { SectionHead } from "./section-head";

/** The runway dressed for the new store: rounded stage, pieces and pin cards, spaced labels, round buttons, ink as foreground. */
export const V2_LOOKBOOK: LookbookDress = {
  frame: cn("container-page py-12 md:py-20", V2_INK),
  label: LABEL,
  stage: "rounded-card",
  arrow: cn(ROUND, "disabled:opacity-30 disabled:active:scale-100"),
  piece: "rounded-inner",
  pin: "rounded-inner",
};

/**
 * The men's Lookbook on a page: his first whole photo told whole, and the way to the rest. While he has none it is the
 * runway of cut-out models (Phase 19d2), today's section in the new dress.
 */
export async function LookbookSection(props: Parameters<typeof Today>[0]) {
  const looks = await getLooks("men");
  const first = looks.find((l) => l.kind === "scene");
  if (!first) return <Today {...props} looks={props.looks.filter((l) => l.kind !== "scene")} dress={V2_LOOKBOOK} />;
  const id = `${props.section.id}-heading`;
  return (
    <section aria-labelledby={id} className="container-page py-12 md:py-20">
      <SectionHead id={id} heading={props.section.heading?.trim() || "The Lookbook"} more={looks.length > 1 ? { label: `See all ${looks.length} looks`, href: HIS_LOOKBOOK } : null} />
      <HisLook look={first} level="h3" />
    </section>
  );
}
