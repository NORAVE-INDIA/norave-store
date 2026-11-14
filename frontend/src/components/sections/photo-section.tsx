import { PhotoPlate } from "@/components/brand/photo-plate";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import type { SectionOf } from "@/lib/api/sections";

/** A full width photograph in depth, with its words laid over it. */
export function PhotoSection({ section, priority = false }: { section: SectionOf<"photo">; priority?: boolean }) {
  const { image, alt, focus, eyebrow, caption } = section;
  return (
    <PhotoPlate
      image={image}
      alt={alt}
      focus={focus}
      priority={priority}
      eyebrow={eyebrow ? <MarkdownLine text={eyebrow} /> : undefined}
      line={caption.trim() ? <Markdown text={caption} /> : undefined}
      className="h-[70vh] min-h-96"
    />
  );
}
