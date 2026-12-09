import type { SectionOf } from "@/lib/api/sections";
import { cn } from "@/lib/utils";

import { SectionWords } from "./section-words";

/** A block of words in the new store (Phase 19d2), left aligned or centred as Mission Control set. */
export function TextSection({ section, level = "h2" }: { section: SectionOf<"text">; level?: "h1" | "h2" }) {
  const { eyebrow, heading, body, cta, align } = section;
  const centre = align === "center";
  return (
    <section className="container-page py-12 md:py-20">
      <div className={cn("max-w-2xl", centre && "mx-auto")}>
        <SectionWords eyebrow={eyebrow} heading={heading} body={body} cta={cta} level={level} big={level === "h1"} centre={centre} />
      </div>
    </section>
  );
}
