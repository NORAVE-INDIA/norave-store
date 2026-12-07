"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { SiteLink } from "@/lib/api/site";
import { cn } from "@/lib/utils";

/** True when the shopper is on this link's page or one under it. */
export function isHere(path: string, href: string): boolean {
  if (!href.startsWith("/")) return false;
  const h = href.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  return h === "/" ? path === "/" : path === h || path.startsWith(`${h}/`);
}

/**
 * Mission Control's menu as a row of category words: centred on a computer, a sideways scroll on a phone. The page
 * open now is underlined in the highlight; the others draw their line on hover.
 */
export function Categories({ nav }: { nav: SiteLink[] }) {
  const path = usePathname() ?? "/";
  if (nav.length === 0) return null;
  return (
    <nav aria-label="Main" className="-mb-px">
      <ul className="flex gap-6 overflow-x-auto px-(--gutter) [scrollbar-width:none] md:justify-center md:gap-10 lg:gap-14 [&::-webkit-scrollbar]:hidden">
        {nav.map((item) => {
          const here = isHere(path, item.href);
          const external = item.href.startsWith("https://");
          return (
            <li key={item.href} className="flex-none">
              <Link
                href={item.href}
                aria-current={here ? "page" : undefined}
                {...(external ? { target: "_blank", rel: "noopener noreferrer", "aria-label": `${item.label} (opens in a new tab)` } : {})}
                className={cn(
                  // Design 5's label: semibold, small, spaced capitals in the body font.
                  "group relative inline-flex min-h-11 items-center text-[0.66rem] font-semibold tracking-[0.16em] uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  here ? "text-foreground" : "text-muted-foreground transition-colors duration-200 hover:text-foreground",
                )}
              >
                {item.label}
                {external ? <ArrowUpRight aria-hidden strokeWidth={1.5} className="ml-1 size-3" /> : null}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-0 bottom-0 h-0.5 origin-center rounded-full transition-transform duration-200 ease-snap",
                    here ? "bg-highlight" : "scale-x-0 bg-foreground group-hover:scale-x-100 group-focus-visible:scale-x-100",
                  )}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
