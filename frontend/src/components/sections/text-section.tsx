import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { Ornament } from "@/components/shared/ornament";
import { HeadingRise } from "@/components/shared/heading-rise";
import type { SectionOf } from "@/lib/api/sections";
import { lineWords } from "@/lib/markdown";
import { cn } from "@/lib/utils";

import { SectionCta } from "./section-cta";

/** A block of words: an eyebrow, a heading, text and a button, left aligned or centred. */
export function TextSection({ section, level = "h2" }: { section: SectionOf<"text">; level?: "h1" | "h2" }) {
  const { eyebrow, heading, body, cta, align } = section;
  const centre = align === "center";
  return (
    <section className="container-page py-16 md:py-24">
      <div className={cn("flex max-w-2xl flex-col", centre ? "mx-auto items-center text-center" : "items-start text-left")}>
        {eyebrow ? (
          <p className="tracking-label mb-5 text-[0.7rem] uppercase text-muted-foreground">
            <MarkdownLine text={eyebrow} />
          </p>
        ) : null}
        {heading ? <HeadingRise as={level} text={lineWords(heading)} className="font-luxe text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.05] font-light text-balance text-ink" /> : null}
        {heading ? (
          <Ornament className={cn("mt-6", centre && "justify-center")} />
        ) : null}
        <Markdown text={body} className="mt-8 text-base leading-relaxed text-pretty text-muted-foreground" />
        {cta ? (
          <SectionCta cta={cta} />
        ) : null}
      </div>
    </section>
  );
}
