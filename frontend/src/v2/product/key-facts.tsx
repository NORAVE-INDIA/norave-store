import type { Product } from "@/lib/api/products";
import { LABEL } from "@/v2/look";

type Detail = Product["details"][number];

/** How many of the details stand large, and how long one may be: a care note belongs in the Details tab. */
const MOST = 4;
const LONGEST = 60;

/** The details in Mission Control's order: the first short ones stand large, the rest are in the Details tab. */
export function splitFacts(details: Detail[]): { key: Detail[]; rest: Detail[] } {
  const key = details.filter((d) => d.value.length <= LONGEST).slice(0, MOST);
  return { key, rest: details.filter((d) => !key.includes(d)) };
}

/** What the piece is, at a glance (owner, 29 Dec 2026): its first facts, large, above the description. */
export function KeyFacts({ details }: { details: Detail[] }) {
  const { key } = splitFacts(details);
  if (key.length === 0) return null;
  return (
    <section aria-labelledby="facts-heading">
      <h2 id="facts-heading" className="sr-only">
        Key facts
      </h2>
      <dl className="grid grid-cols-2 gap-x-6 border-b border-border">
        {key.map((d, i) => (
          // The promises above end in a line, so the first two need none. One left over at the end takes the whole line.
          <div key={i} className="flex flex-col gap-1.5 border-border pb-5 last:odd:col-span-2 nth-[n+3]:border-t nth-[n+3]:pt-4">
            <dt className={`${LABEL} wrap-break-word text-muted-foreground`}>{d.label}</dt>
            <dd className="font-luxe text-[1.375rem] leading-tight wrap-break-word text-pretty text-foreground lining-nums">{d.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
