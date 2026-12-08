import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Markdown } from "@/components/shared/markdown";
import { Wordmark } from "@/components/shared/wordmark";
import type { Site } from "@/lib/api/site";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";

/**
 * The new store's footer (Phase 19c, design 5), all from Mission Control: the closing note set large, the social
 * links as round chips, the link columns, and the lockup across the foot of the page.
 */
export function V2Footer({ site }: { site: Site }) {
  const { footer, brand } = site;
  return (
    <footer className="mt-auto overflow-hidden px-(--gutter) pt-14 pb-10 md:pt-20">
      <div className="grid gap-12 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
        <div className="flex flex-col items-start gap-6">
          <Markdown text={footer.note} className="max-w-[30ch] font-display text-xl leading-snug text-pretty text-foreground md:text-[1.35rem]" />
          {footer.social.length > 0 ? (
            <ul className="flex list-none flex-wrap gap-2">
              {footer.social.map((s) => (
                <li key={s.href}>
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${s.label} (opens in a new tab)`}
                    className="group inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm text-foreground transition-[border-color,transform] duration-200 ease-snap hover:border-foreground/40 active:scale-[0.97]"
                  >
                    {s.label}
                    <ArrowUpRight aria-hidden strokeWidth={1.5} className="size-3.5 transition-transform duration-200 ease-snap group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {footer.columns.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {footer.columns.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p className={cn(LABEL, "mb-3 text-muted-foreground")}>{col.title}</p>
                <ul className="list-none">
                  {col.links.map((l, i) => (
                    <li key={`${i}-${l.href}`}>
                      <Link href={l.href} className="inline-flex min-h-11 items-center text-sm text-foreground underline-offset-4 hover:underline sm:min-h-9">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        ) : null}
      </div>
      {/* The name is already in the header for screen readers; here it is the page's closing mark. */}
      <div aria-hidden className="mt-16 flex justify-center md:mt-24">
        <Wordmark name={brand.name} tagline={brand.tagline} size="xl" href={null} />
      </div>
    </footer>
  );
}
