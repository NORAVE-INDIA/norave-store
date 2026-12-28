import { ArrowRight } from "lucide-react";
import Image from "next/image";

import { HeadingRise } from "@/components/shared/heading-rise";
import { MarkdownLine } from "@/components/shared/markdown";
import type { SectionOf } from "@/lib/api/sections";
import { lineWords } from "@/lib/markdown";
import { cn } from "@/lib/utils";

import { lastWordItalic } from "../home/aurora-opening";
import { LABEL, PILL } from "../look";
import { DoorColours } from "./door-colours";
import { DoorLink } from "./door-link";

/**
 * The door on the men's front page (WOMENS-STORE-PLAN.md): a window into the women's side, her colours already moving
 * behind the glass. `data-her` puts her own colours on everything inside. Its words and photo are Mission Control's, and
 * it is on the page only while everyone may go through it.
 */
export function DoorSection({ section }: { section: SectionOf<"door"> }) {
  const { id, eyebrow, heading, button_label, image, alt, focus } = section;
  return (
    <section aria-labelledby={`${id}-heading`} className="container-page py-12 md:py-20">
      <DoorLink
        data-her
        className={cn(
          "group relative isolate grid overflow-hidden rounded-card text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-transparent",
          image && "md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]",
        )}
      >
        <DoorColours />
        <div className="flex flex-col items-start justify-end gap-5 p-6 pt-14 md:p-14">
          {eyebrow ? (
            <p className={LABEL}>
              <MarkdownLine text={eyebrow} />
            </p>
          ) : null}
          <HeadingRise as="h2" id={`${id}-heading`} text={lastWordItalic(lineWords(heading || "The women's store"))} className="font-luxe text-[clamp(2.5rem,5.4vw,5rem)] leading-[0.96] font-light text-balance" />
          <span data-pill className={cn(PILL, "group-active:scale-[0.97]")}>
            {button_label || "Shop women"}
            <ArrowRight aria-hidden strokeWidth={1.75} className="size-4 transition-transform duration-200 ease-snap motion-reduce:transition-none [@media(hover:hover)]:group-hover:translate-x-0.5" />
          </span>
        </div>
        {image ? (
          <div className="p-1.5 pt-0 md:p-2 md:pl-0">
            <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[calc(var(--radius-card)-6px)] bg-surface md:aspect-[5/6]">
              <Image src={image} alt={alt} fill unoptimized sizes="(min-width: 768px) 45vw, 100vw" className="object-cover" style={{ objectPosition: focus }} /> {/* the point Mission Control keeps in view */}
            </div>
          </div>
        ) : null}
      </DoorLink>
    </section>
  );
}
