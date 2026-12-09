import Link from "next/link";

import { MarkdownLine } from "@/components/shared/markdown";
import type { Site } from "@/lib/api/site";
import { lineWords, plainLine } from "@/lib/markdown";

// The whole bar is the link's tap area (the after layer covers it), so a one line bar is still easy to tap.
const LINK = "min-w-0 underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:underline focus-visible:outline-none";

/**
 * The thin bar above the header, written in Mission Control. Its words are a Markdown line (bold and italic).
 * A link to a store page stays in the tab; an outside address opens a new one and says so. Below desktop width
 * the bar is at least 44 pixels tall so it is easy to tap.
 */
export function AnnouncementBar({ announcement }: { announcement: NonNullable<Site["announcement"]> }) {
  const text = (
    // In the new store: design 5's label spacing, a touch heavier, bold parts still bolder.
    <span className="tracking-label block text-[0.65rem] leading-relaxed text-balance uppercase sm:text-[0.7rem] [&_strong]:font-semibold v2:font-medium v2:tracking-[0.16em]">
      <MarkdownLine text={announcement.text} />
    </span>
  );
  const href = announcement.href;
  // The words as one plain label, so a screen reader hears "Shop hats" and not the styled parts run together.
  const name = plainLine(lineWords(announcement.text));
  return (
    <div className="relative bg-badge text-background">
      <div className="container-page flex min-h-11 items-center justify-center py-2 text-center lg:min-h-9">
        {!href ? (
          text
        ) : href.startsWith("/") ? (
          <Link href={href} aria-label={name} className={LINK}>
            {text}
          </Link>
        ) : (
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} (opens in a new tab)`} className={LINK}>
            {text}
          </a>
        )}
      </div>
    </div>
  );
}
