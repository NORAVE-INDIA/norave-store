import Image from "next/image";

import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import type { SectionOf } from "@/lib/api/sections";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";

/**
 * A photograph in the new store (Phase 19d2): a tall rounded card like the story reel, its words light over a soft
 * shade at the foot. Still: the reel is the page's one moving picture.
 */
export function PhotoSection({ section, priority = false }: { section: SectionOf<"photo">; priority?: boolean }) {
  const { image, alt, focus, eyebrow, caption } = section;
  const words = Boolean(eyebrow || caption.trim());
  return (
    <section className="container-page py-4 md:py-8">
      {/* At least the photo's height, and taller when long words need it, so a long caption is never cut. */}
      <div className="on-photo relative isolate flex min-h-[max(20rem,min(70svh,40rem))] flex-col justify-end overflow-hidden rounded-card bg-surface shadow-lift">
        {/* The photo's focus is Mission Control's, a position only it knows. */}
        <Image src={image} alt={alt} fill priority={priority} unoptimized sizes="(min-width: 1536px) 1440px, 100vw" className="object-cover" style={{ objectPosition: focus }} />
        {words ? (
          <>
            <div aria-hidden className="photo-scrim absolute inset-0" />
            <div className="relative z-10 grid max-w-2xl gap-3 p-6 pt-16 md:p-10 md:pt-24">
              {eyebrow ? (
                <p className={cn(LABEL, "opacity-85")}>
                  <MarkdownLine text={eyebrow} />
                </p>
              ) : null}
              {caption.trim() ? <Markdown text={caption} className="font-luxe font-light text-[clamp(1.6rem,3.5vw,2.75rem)] leading-tight text-balance" /> : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
