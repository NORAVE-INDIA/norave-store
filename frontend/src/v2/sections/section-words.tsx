import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import type { SectionCta } from "@/lib/api/sections";
import { lineWords } from "@/lib/markdown";
import { cn } from "@/lib/utils";

import { LABEL, PILL } from "../look";

type Props = {
  eyebrow: string;
  heading: string;
  body: string;
  cta: SectionCta | null;
  level: "h1" | "h2";
  /** The page's opening words, set larger; a later section's are a step smaller. */
  big?: boolean;
  centre?: boolean;
};

/**
 * A section's words in the new store (Phase 19d): the spaced label, the headline in the house headline face rising word by
 * word, the body, and the ink pill. Shared by the home page's opening, the hero and the text section.
 */
export function SectionWords({ eyebrow, heading, body, cta, level, big = false, centre = false }: Props) {
  return (
    <div className={cn("flex flex-col gap-4 md:gap-5", centre ? "items-center text-center" : "items-start text-left")}>
      {eyebrow ? (
        <p className={cn(LABEL, "text-muted-foreground")}>
          <MarkdownLine text={eyebrow} />
        </p>
      ) : null}
      {heading ? (
        <HeadingRise
          as={level}
          immediate={level === "h1"}
          text={lineWords(heading)}
          // The size first: tailwind-merge drops a leading that comes before a font size.
          className={cn(big ? "text-[clamp(2.5rem,5.6vw,5.25rem)]" : "text-[clamp(1.9rem,3.6vw,3rem)]", "font-luxe font-light leading-[0.98] text-balance text-foreground")}
        />
      ) : null}
      {body ? <Markdown text={body} className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground" /> : null}
      {cta ? (
        <Link href={cta.href} className={cn(PILL, "mt-1")}>
          {cta.label}
          <ArrowRight aria-hidden strokeWidth={1.75} className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}
