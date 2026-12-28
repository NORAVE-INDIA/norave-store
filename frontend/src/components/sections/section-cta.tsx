import Link from "next/link";

import { Magnetic } from "@/components/shared/magnetic";
import type { SectionCta as Cta } from "@/lib/api/sections";
import { cn } from "@/lib/utils";

/** The button on a hero or text section. The link was already checked when the section was read. */
export function SectionCta({ cta, className }: { cta: Cta; className?: string }) {
  return (
    <Magnetic className="mt-10">
      <Link
        href={cta.href}
        className={cn(
          "tracking-label inline-flex min-h-12 items-center border border-foreground px-8 text-xs uppercase text-foreground transition-[color,background-color,box-shadow] duration-(--duration-base) hover:bg-foreground hover:text-background",
          className,
        )}
      >
        {cta.label}
      </Link>
    </Magnetic>
  );
}
