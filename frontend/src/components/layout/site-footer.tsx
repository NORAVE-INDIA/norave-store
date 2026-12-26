import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Markdown } from "@/components/shared/markdown";
import { Wordmark } from "@/components/shared/wordmark";
import { AppButton } from "@/features/app-card/app-button";
import type { Site } from "@/lib/api/site";

export function SiteFooter({ site }: { site: Site }) {
  const { footer, brand } = site;
  return (
    <footer className="mt-auto border-t border-border [body:has([data-loading-screen])_&]:hidden">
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
          {site.app.on ? (
            <AppButton
              words={site.app.words}
              className="tracking-label inline-flex min-h-11 items-center gap-2 text-[0.7rem] text-muted-foreground uppercase transition-colors duration-(--duration-base) hover:text-foreground"
            />
          ) : null}
        </div>

        {footer.columns.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {footer.columns.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p className="tracking-label mb-3 text-[0.7rem] uppercase text-muted-foreground">{col.title}</p>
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

      <FooterNote note={footer.note} />
    </footer>
  );
}

function FooterNote({ note }: { note: string }) {
  return (
    <div className="border-t border-border">
      <div className="container-page py-6">
        <Markdown text={note} className="max-w-prose text-xs text-pretty text-muted-foreground" />
      </div>
    </div>
  );
}

/**
 * Checkout's footer: only the closing note from Mission Control (how to write to us). Checkout stays focused, with
 * no link columns or social links leading away from paying (Baymard, enclosed checkout); the steps link to how
 * delivery and refunds work themselves.
 */
export function CheckoutFooter({ note }: { note: string }) {
  // On a phone the pay bar sits over the foot of the page, so the page ends with room for it.
  return <footer className="mt-auto [body:has([data-pay-bar])_&]:pb-[var(--pay-bar,9rem)] md:[body:has([data-pay-bar])_&]:pb-0">{note.trim() ? <FooterNote note={note} /> : null}</footer>;
}
