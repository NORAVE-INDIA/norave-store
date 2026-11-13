import Link from "next/link";

import { MarkdownLine } from "@/components/shared/markdown";
import type { Site } from "@/lib/api/site";
import { lineWords, plainLine } from "@/lib/markdown";

const LINK = "min-w-0 underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none";

/**
 * The thin bar above the header, written in Mission Control. Its words are a Markdown line (bold and italic).
 * A link to a store page stays in the tab; an outside address opens a new one and says so.
 */
export function AnnouncementBar({ announcement }: { announcement: NonNullable<Site["announcement"]> }) {
  const text = (
    <span className="tracking-label block text-[0.65rem] leading-relaxed text-balance uppercase sm:text-[0.7rem]">
      <MarkdownLine text={announcement.text} />
    </span>
  );
  const href = announcement.href;
  // The words as one plain label, so a screen reader hears "Shop hats" and not the styled parts run together.
  const name = plainLine(lineWords(announcement.text));
  return (
    <div className="bg-badge text-background">
      <div className="container-page flex min-h-9 items-center justify-center py-2 text-center">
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
