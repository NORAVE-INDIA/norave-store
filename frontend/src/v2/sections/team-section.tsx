import { type TeamLook, TeamShowcase } from "@/components/sections/team-showcase";
import type { Person } from "@/lib/sections/people";

import { LABEL } from "../look";

const LOOK: TeamLook = { corners: "rounded-inner", role: LABEL };

/**
 * The partners in the new store (Phase 19d2): today's showcase with the house's rounded portraits and spaced labels.
 * The showcase draws its names and marks in ink, so here ink is the new store's foreground.
 */
export function TeamSection({ people }: { people: Person[] }) {
  return (
    <section className="container-page py-12 [--ink:var(--foreground)] md:py-20">
      <TeamShowcase people={people} look={LOOK} />
    </section>
  );
}
