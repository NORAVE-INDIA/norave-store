import { ChangingPhoto } from "@/components/shared/changing-photo";
import type { ProductImage as Img } from "@/lib/api/products";
import { cn } from "@/lib/utils";

type Props = {
  image: Img;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** A file of this photo already in the browser, shown until its own is in (ProductImage). */
  ready?: string;
  /** The photo now asked for comes before the one on show. */
  back?: boolean;
};

/** A product photo standing on the page on a soft shadow, with a faint reflection under it. It stays still (owner, 1 Jan 2027). */
export function FloatingStage({ image, sizes, priority, className, ready, back }: Props) {
  return (
    <div className={cn("relative isolate pb-[14%]", className)}>
      <div className="relative aspect-[4/5] overflow-hidden bg-surface v2:rounded-card shadow-[0_2px_4px_rgba(0,0,0,0.08),0_40px_60px_-24px_rgba(0,0,0,0.35)]">
        <ChangingPhoto image={image} sizes={sizes} priority={priority} ready={ready} back={back} className="size-full object-cover" />
      </div>
      {/* The reflection: the same photo upside down, fading into the floor, and the soft floor shadow under it. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-[6%] bottom-0 h-[14%] overflow-hidden opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_85%)] dark:opacity-20">
        <div className="relative aspect-[4/5] -scale-y-100 overflow-hidden blur-[2px] v2:rounded-card">
          <ChangingPhoto image={{ ...image, alt: "" }} sizes={sizes} soft className="size-full object-cover" />
        </div>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-[14%] bottom-[11%] -z-10 h-6 rounded-[50%] bg-ink/20 blur-xl" />
    </div>
  );
}
