import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductCutout } from "@/lib/api/products";

export type LedgePiece = ProductCutout & { slug: string };

/**
 * The piece picked in Mission Control, standing on the window's ledge in place of the house hat (W3): its own
 * see-through photo, never tinted, opening its page. It is measured by the window's height, as the 3D is, so it stands
 * on the lamp's pool of light at every width: the numbers are where that pool falls in window-scene.ts (PLACE).
 */
export function LedgePieceLink({ piece, onBroken }: { piece: LedgePiece; onBroken: () => void }) {
  const { image, name, slug, shift_x, shift_y } = piece;
  return (
    <Link
      href={`/products/${slug}`}
      // A photo that will not load brings the house hat back.
      onErrorCapture={onBroken}
      // Measured from the piece's own photo in Mission Control, so no class can hold it.
      style={{ "--across": `${shift_x}%`, "--down": `${shift_y}%` } as CSSProperties}
      className="group pointer-events-auto absolute top-[41.5cqh] left-1/2 flex w-[31cqh] -translate-x-1/2 flex-col items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring md:top-[69cqh] md:left-[calc(50%+35.4cqh)] md:w-[52cqh]"
    >
      <span className="absolute inset-x-0 bottom-full flex h-[24cqh] items-end justify-center md:h-[42cqh]">
        <span aria-hidden className="absolute inset-x-[12%] -bottom-[1.5cqh] h-[4cqh] rounded-[50%] bg-ink/45 blur-lg dark:bg-black/80" />
        <ProductImage
          image={image}
          sizes="(min-width: 48rem) min(29rem, 33vw), 14rem"
          priority
          className="relative max-h-full w-auto max-w-full object-contain object-bottom [transform:translate(var(--across),var(--down))] transition-[translate,scale] duration-300 ease-snap group-hover:-translate-y-1 group-active:scale-[0.98]"
        />
      </span>
      <span className="mt-[1.5cqh] inline-flex min-h-11 items-center gap-1.5 px-3 text-sm text-foreground md:mt-[2cqh]">
        {name}
        <ArrowRight aria-hidden strokeWidth={1.75} className="size-3.5 transition-transform duration-200 ease-snap group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
