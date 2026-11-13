import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Markdown } from "@/components/shared/markdown";
import { Wordmark } from "@/components/shared/wordmark";
import type { Site } from "@/lib/api/site";

export function SiteFooter({ site }: { site: Site }) {
  const { footer, brand } = site;
  return (
    <footer className="mt-auto border-t border-border">
      <div className="container-page grid gap-12 py-14 md:grid-cols-[minmax(0,1.2fr)_minmax(0,3fr)] md:py-20">
        <div className="flex flex-col items-start gap-6">
          <Wordmark name={brand.name} tagline={brand.tagline} size="sm" />
          {footer.social.length > 0 ? (
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              {footer.social.map((s) => (
                <li key={s.href}>
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${s.label} (opens in a new tab)`}
                    className="group tracking-label inline-flex min-h-11 items-center gap-1.5 text-[0.7rem] uppercase text-muted-foreground transition-colors duration-(--duration-base) hover:text-foreground"
                  >
                    {s.label}
                    <ArrowUpRight
                      aria-hidden
                      strokeWidth={1.5}
                      className="size-3 transition-transform duration-(--duration-base) ease-(--ease-soft) group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    />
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
                <h2 className="tracking-label mb-3 text-[0.7rem] uppercase text-muted-foreground">{col.title}</h2>
                <ul>
                  {col.links.map((l, i) => (
                    <li key={`${i}-${l.href}`}>
                      <Link
                        href={l.href}
                        className="inline-flex min-h-11 items-center text-sm text-foreground underline-offset-4 hover:underline sm:min-h-9"
                      >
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

      <div className="border-t border-border">
        <div className="container-page py-6">
          <Markdown text={footer.note} className="max-w-prose text-xs text-pretty text-muted-foreground" />
        </div>
      </div>
    </footer>
  );
}
