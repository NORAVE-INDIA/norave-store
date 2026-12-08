import { TeamShowcase } from "@/components/sections/team-showcase";
import type { Person } from "@/lib/sections/people";

/** The partners in the new store (Phase 19d2): today's showcase with the house's rounded portraits. */
export function TeamSection({ people }: { people: Person[] }) {
  return (
    <section className="container-page py-12 md:py-20">
      <TeamShowcase people={people} portraitClassName="rounded-inner" />
    </section>
  );
}
