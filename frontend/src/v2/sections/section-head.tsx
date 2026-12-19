import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HeadingRise } from "@/components/shared/heading-rise";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";

/**
 * The heading row over a grid in the new store (Phase 19d2): the heading in the display face on the left and, when
 * pieces are left out, the way to all of them on the right, so it is seen before the grid, not after it.
 */
/** `action` takes the link's place for a button, such as Clear on Recently viewed (U3). */
export function SectionHead({ id, heading, more, action }: { id: string; heading: string; more?: { label: string; href: string } | null; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex items-baseline justify-between gap-4 md:mb-10">
      <HeadingRise as="h2" id={id} text={heading} className="text-[clamp(1.75rem,3.2vw,2.75rem)] font-luxe font-light leading-none text-balance text-foreground" />
      {more ? (
        <Link
          href={more.href}
          className={cn(
            LABEL,
            "group -mr-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
        >
          {more.label}
          <ArrowRight aria-hidden strokeWidth={1.75} className="size-3.5 transition-transform duration-200 ease-snap motion-reduce:transition-none [@media(hover:hover)]:group-hover:translate-x-0.5" />
        </Link>
      ) : (
        action
      )}
    </div>
  );
}
