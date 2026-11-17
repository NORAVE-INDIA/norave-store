import type { Person } from "@/lib/sections/people";

import { TeamShowcase } from "./team-showcase";

/** A run of people from Mission Control (the partners on About), shown as the team showcase. */
export function TeamSection({ people }: { people: Person[] }) {
  return (
    <section className="container-page py-12 md:py-20">
      <TeamShowcase people={people} />
    </section>
  );
}
