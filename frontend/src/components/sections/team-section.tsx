import Image from "next/image";

import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { initials, type Person } from "@/lib/sections/people";

/**
 * A run of people from Mission Control (the partners on About), as one grid: one column on a phone, two at tablet
 * width, three on a computer. Each person: a 4 by 5 portrait (or their initials until there is one), the role as a
 * label after a short rule, the name in the display face and a few words.
 */
export function TeamSection({ people }: { people: Person[] }) {
  return (
    <section className="container-page py-12 md:py-20">
      <ul className="grid list-none grid-cols-1 gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-12">
        {people.map((p) => (
          <PersonCard key={p.id} person={p} />
        ))}
      </ul>
    </section>
  );
}

function PersonCard({ person }: { person: Person }) {
  const { heading, eyebrow, body, image, alt, focus } = person;
  return (
    <li className="flex flex-col">
      <div className="relative aspect-[4/5] overflow-hidden bg-muted">
        {image ? (
          <Image src={image} alt={alt} fill unoptimized sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw" className="object-cover" style={{ objectPosition: focus }} />
        ) : (
          <span aria-hidden className="absolute inset-0 grid place-items-center font-luxe text-[clamp(3rem,9vw,5rem)] font-light text-muted-foreground">
            {initials(heading)}
          </span>
        )}
      </div>
      {eyebrow ? (
        <p className="rule-label tracking-label mt-7 text-[0.7rem] uppercase text-muted-foreground">
          <span>
            <MarkdownLine text={eyebrow} />
          </span>
        </p>
      ) : null}
      <h3 className="mt-3 font-luxe text-[1.75rem] leading-[1.15] font-light text-balance text-ink">
        <MarkdownLine text={heading} />
      </h3>
      {body ? <Markdown text={body} className="mt-4 text-[0.95rem] leading-relaxed text-pretty text-muted-foreground" /> : null}
    </li>
  );
}
