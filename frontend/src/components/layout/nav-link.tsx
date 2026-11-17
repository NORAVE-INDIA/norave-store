import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/** Header link with a hairline that grows from the centre on hover and focus. An outside address opens a new tab and says so. */
export function NavLink({ href, label, className }: { href: string; label: string; className?: string }) {
  const external = href.startsWith("https://");
  return (
    <Link
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer", "aria-label": `${label} (opens in a new tab)` } : {})}
      className={cn(
        "tracking-label group relative inline-flex min-h-11 items-center text-[0.7rem] uppercase text-foreground",
        "outline-none focus-visible:outline-none",
        className,
      )}
    >
      {label}
      {external ? <ArrowUpRight aria-hidden strokeWidth={1.5} className="ml-1 size-3" /> : null}
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-0 bottom-2.5 h-px origin-center scale-x-0 bg-foreground",
          "transition-transform duration-(--duration-base) ease-(--ease-soft)",
          "group-hover:scale-x-100 group-focus-visible:scale-x-100",
        )}
      />
    </Link>
  );
}
