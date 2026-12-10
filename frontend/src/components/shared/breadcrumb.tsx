import Link from "next/link";

type Step = { label: string; href: string };

/**
 * Where a page sits, as links back from it. The page itself is the heading below, so it is not repeated here. A trail
 * of one step (Home alone, for a piece in no collection or the shop) says nothing and read like a stray word, so it is
 * left out (owner, 10 Dec 2026).
 */
export function Breadcrumb({ trail }: { trail: Step[] }) {
  if (trail.length < 2) return null;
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
