import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HeadingRise } from "@/components/shared/heading-rise";
import { cn } from "@/lib/utils";

/** A heading on the women's side: the headline face, light and in italic. Goes after its size in cn(), which would drop the line height. */
export const HER_TITLE = "font-luxe leading-[0.95] font-light text-balance text-foreground italic";
/** A photo breathing a little larger under the mouse. */
export const HER_ZOOM = "transition-transform duration-700 ease-out motion-reduce:transition-none";
/** An arrow that leans the way it leads. */
export const HER_ARROW = "size-4 flex-none transition-transform duration-200 ease-snap motion-reduce:transition-none [@media(hover:hover)]:group-hover:translate-x-0.5";

/** The quiet way onwards, under a heading or at the end of a page. */
export function SeeAll({ label, href }: { label: string; href: string }) {
  return (
    <Link
      href={href}
      className="group inline-flex min-h-11 items-center gap-2 rounded-full bg-(--plate) px-5 text-sm font-medium text-foreground outline-none transition-[scale] duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
      <ArrowRight aria-hidden strokeWidth={1.75} className={HER_ARROW} />
    </Link>
  );
}

/** A section's heading on the women's side, in the middle, with its way to the whole of it under it. */
export function HerHead({ id, heading, more }: { id: string; heading: string; more?: { label: string; href: string } | null }) {
  return (
    <div className="mb-8 flex flex-col items-center gap-4 text-center md:mb-14 md:gap-5">
      <HeadingRise as="h2" id={id} text={heading} className={cn("text-[clamp(2.25rem,4.6vw,4rem)]", HER_TITLE)} />
      {more ? <SeeAll {...more} /> : null}
    </div>
  );
}
