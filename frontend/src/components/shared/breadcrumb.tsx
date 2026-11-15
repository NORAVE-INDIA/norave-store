import Link from "next/link";

type Step = { label: string; href: string };

/** Where a page sits, as links back from it. The page itself is the heading below, so it is not repeated here. */
export function Breadcrumb({ trail }: { trail: Step[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="tracking-label flex list-none flex-wrap items-center gap-x-2 text-[0.7rem] uppercase text-muted-foreground">
        {trail.map((step, i) => (
          <li key={step.href} className="flex items-center gap-2">
            {i > 0 ? <span aria-hidden>/</span> : null}
            <Link href={step.href} className="inline-flex min-h-11 items-center transition-colors duration-(--duration-base) hover:text-foreground">
              {step.label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
