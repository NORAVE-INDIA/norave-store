import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { type Side, SIDE_NAME } from "@/lib/side/side";
import { cn } from "@/lib/utils";

/** `more` is off when this side showed nothing, so the line never says "5 more" of none. */
export type OtherSideProps = { side: Side; count: number; href: string; more?: boolean };

/** One line to the same thing on the other side of the store: "5 more pieces in Men". */
export function OtherSide({ side, count, href, more = true, className }: OtherSideProps & { className?: string }) {
  return (
    <p className={cn("flex", className)}>
      <Link
        href={href}
        className="group inline-flex min-h-11 items-center gap-2 text-base text-foreground underline decoration-border-strong underline-offset-8 outline-none transition-colors duration-200 hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {count} {more ? "more " : ""}
        {count === 1 ? "piece" : "pieces"} in {SIDE_NAME[side]}
        <ArrowRight aria-hidden strokeWidth={1.5} className="size-4 transition-transform duration-200 ease-snap group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </Link>
    </p>
  );
}
