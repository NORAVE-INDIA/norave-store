import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { InstagramMark, isInstagram } from "@/components/brand/instagram-mark";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { AppButton } from "@/features/app-card/app-button";
import type { Site } from "@/lib/api/site";
import { linkEmails } from "@/lib/markdown";
import { looksOf } from "@/lib/season";
import { HERS, SIDE_NAME } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { CHIP, LABEL } from "../look";
import { FootLight } from "../season/foot-light";
import { ColoursChip } from "./colours-chip";

const FOOT_LINK = "inline-flex min-h-11 items-center text-sm text-foreground underline-offset-4 hover:underline sm:min-h-9";

/**
 * The new store's footer (Phase 19c, design 5), all from Mission Control: the closing note, the social links as round
 * chips (Instagram with its glyph) and the link columns. No lockup at the foot (owner, 8 Dec 2026): the header already carries it.
 */
export function V2Footer({ site }: { site: Site }) {
  const { footer, season } = site;
  const moves = site.women.state !== "off" && site.women.wall === "moving";
  const closing = looksOf(season).map((look) => [look, <MarkdownLine key={look} text={season.words[look].closing} />]);
  return (
    <footer className="mt-auto overflow-hidden px-(--gutter) pt-14 pb-10 md:pt-20 [body:has([data-loading-screen])_&]:hidden">
      {closing.length > 0 ? <FootLight season={season} words={Object.fromEntries(closing)} /> : null}
      <div className="grid gap-12 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
        <div className="flex flex-col items-start gap-6">
          {/* The note carries the email and the copyright, so it reads as a quiet line, not a headline (owner, 8 Dec 2026). */}
          <Markdown text={linkEmails(footer.note).replace(/© /g, "© ")} className="max-w-[40ch] text-sm leading-relaxed text-pretty text-muted-foreground" />
          {footer.social.length > 0 || moves ? (
            <ul className="flex list-none flex-wrap gap-2">
              {footer.social.map((s) => (
                <li key={s.href}>
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${s.label} (opens in a new tab)`}
                    className={cn(CHIP, "group inline-flex")}
                  >
                    {isInstagram(s.href) ? <InstagramMark className="size-4" /> : null}
                    {s.label}
                    <ArrowUpRight aria-hidden strokeWidth={1.5} className="size-3.5 transition-transform duration-200 ease-snap group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </a>
                </li>
              ))}
              {moves ? (
                <li className="contents">
                  <ColoursChip />
                </li>
              ) : null}
            </ul>
          ) : null}
          {site.app.on ? (
            <AppButton
              words={site.app.words}
              className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            />
          ) : null}
        </div>
        {footer.columns.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {footer.columns.map((col, n) => (
              <nav key={col.title} aria-label={col.title}>
                <p className={cn(LABEL, "mb-3 text-muted-foreground")}>{col.title}</p>
                <ul className="list-none">
                  {/* Both sides lead the first column, for whoever may see both. */}
                  {n === 0 && site.women.state !== "off"
                    ? (["men", "women"] as const).map((side) => (
                        <li key={side} className="hidden [[data-women]_&]:list-item">
                          <Link href={side === "women" ? HERS.home : "/"} className={FOOT_LINK}>
                            {SIDE_NAME[side]}
                          </Link>
                        </li>
                      ))
                    : null}
                  {col.links.map((l, i) => (
                    <li key={`${i}-${l.href}`}>
                      <Link href={l.href} className={FOOT_LINK}>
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
    </footer>
  );
}
