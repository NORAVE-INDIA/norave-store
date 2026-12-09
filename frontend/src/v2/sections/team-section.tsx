import { type TeamDress, TeamShowcase } from "@/components/sections/team-showcase";
import type { Person } from "@/lib/sections/people";
import { cn } from "@/lib/utils";

import { LABEL, V2_INK } from "../look";

const DRESS: TeamDress = { corners: "rounded-inner", role: LABEL };

/**
 * The partners in the new store (Phase 19d2): today's showcase with the house's rounded portraits and spaced labels.
 * The showcase draws its names and marks in ink, so the frame makes ink the new store's foreground.
 */
export function TeamSection({ people }: { people: Person[] }) {
  return (
    <section className={cn("container-page py-12 md:py-20", V2_INK)}>
      <TeamShowcase people={people} dress={DRESS} />
    </section>
  );
}
