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
      <div className="on-photo relative isolate h-[min(70svh,40rem)] min-h-80 overflow-hidden rounded-card bg-surface shadow-lift">
        {/* The photo's focus is Mission Control's, a position only it knows. */}
        <Image src={image} alt={alt} fill priority={priority} unoptimized sizes="(min-width: 1536px) 1440px, 100vw" className="object-cover" style={{ objectPosition: focus }} />
        {words ? (
          <>
            <div aria-hidden className="photo-scrim absolute inset-x-0 bottom-0 h-3/5" />
            <div className="absolute inset-x-6 bottom-6 z-10 grid max-w-2xl gap-3 md:inset-x-10 md:bottom-10">
              {eyebrow ? (
                <p className={cn(LABEL, "opacity-85")}>
                  <MarkdownLine text={eyebrow} />
                </p>
              ) : null}
              {caption.trim() ? <Markdown text={caption} className="font-display text-[clamp(1.6rem,3.5vw,2.75rem)] leading-tight text-balance" /> : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
