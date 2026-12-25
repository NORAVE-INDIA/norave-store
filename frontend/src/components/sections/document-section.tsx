import { Markdown } from "@/components/shared/markdown";
import { Ornament } from "@/components/shared/ornament";
import type { SectionOf } from "@/lib/api/sections";
import { documentHeadings, updatedLabel } from "@/lib/document";

import { DocumentContents } from "./document-contents";

import "@/styles/document.css";

/** The reading page's two columns on a computer: the contents list, then the words. A story's head follows them. */
export const DOC_COLUMNS = "lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-16 xl:grid-cols-[15rem_minmax(0,1fr)] xl:gap-x-24";

/**
 * A long reading page from Mission Control (privacy, terms): the title, the day it last changed, a contents list and
 * the words. The frame is the brand's (the serif title, the ornament, the label type); the column stays calm for
 * reading: body type a little above the usual size, about 68 characters to a line, real contrast, and each part
 * opened by its own heading with room above it.
 */
export function DocumentSection({ section, level = "h2" }: { section: SectionOf<"document">; level?: "h1" | "h2" }) {
  const { heading, updated, body } = section;
  const Title = level;
  const day = updatedLabel(updated);
  const headings = documentHeadings(body);

  return (
    <article className="doc-article container-page py-16 md:py-24">
      <div className={DOC_COLUMNS}>
        <header className="doc-head max-w-[42rem] lg:col-start-2">
          {heading ? <Title className="font-luxe text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.05] font-light text-balance text-ink">{heading}</Title> : null}
          {heading ? <Ornament className="mt-6" /> : null}
          {day ? (
            <p className="doc-updated rule-label tracking-label mt-6 text-[0.7rem] uppercase text-muted-foreground">
              <span>
                Last updated <time dateTime={updated}>{day}</time>
              </span>
            </p>
          ) : null}
        </header>
        <DocumentContents
          headings={headings}
          className="doc-contents mt-10 border-y border-border py-6 lg:sticky lg:top-28 lg:col-start-1 lg:row-start-2 lg:mt-14 lg:max-h-[calc(100dvh-9rem)] lg:self-start lg:overflow-y-auto lg:border-y-0 lg:py-0"
        />
        <Markdown
          document
          text={body}
          className="doc-body mt-10 max-w-[68ch] text-[1.0625rem] leading-[1.75] text-pretty text-foreground lg:col-start-2 lg:row-start-2 lg:mt-14 [&>*+*]:mt-[1.1em] [&>h2]:mt-[2.6em] [&>h2:first-child]:mt-0 [&>h3]:mt-[2em] [&>h2+*]:mt-[0.9em] [&>h3+*]:mt-[0.6em]"
        />
        <Ornament className="mt-20 justify-center lg:col-start-2 lg:max-w-[68ch]" />
      </div>
    </article>
  );
}
