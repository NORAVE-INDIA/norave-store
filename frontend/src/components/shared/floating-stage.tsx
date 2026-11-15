"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useInView, useReducedMotion } from "motion/react";
import { type PointerEvent, useRef, useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Img } from "@/lib/api/products";
import { cn } from "@/lib/utils";

/** How much the loupe magnifies. */
export const LOUPE_ZOOM = 2.4;

/** The largest version of a photo, for the loupe to read the leather from. */
export function largestSource(image: Img): string | null {
  const best = [...image.sources].sort((a, b) => b.width - a.width)[0];
  return best?.src ?? null;
}

/**
 * The shift that puts point (x, y) of the photo, 0 to 1, in the middle of the loupe. The zoomed photo is LOUPE_ZOOM
 * times the box (width w, height h), placed with its top left corner at the loupe's centre, then moved back by this.
 */
export function loupeShift(x: number, y: number, w: number, h: number): string {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return `translate(${(-clamp(x) * w * LOUPE_ZOOM).toFixed(1)}px, ${(-clamp(y) * h * LOUPE_ZOOM).toFixed(1)}px)`;
}

type Props = {
  image: Img;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** Turn the loupe off, for example where the photo is a link. */
  loupe?: boolean;
};

/**
 * A product photo that floats above the page on a soft shadow, with a faint reflection under it. Hold it (press,
 * or point with a mouse) and a round loupe follows the finger or cursor, showing the leather close up.
 */
export function FloatingStage({ image, sizes, priority, className, loupe = true }: Props) {
  const still = useReducedMotion() ?? false;
  const box = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const src = loupe ? largestSource(image) : null;
  const inView = useInView(box);
  const fetched = useRef(false);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !src) return;
    // The large photo starts loading on the first touch, so the loupe has it by the time it opens.
    if (!fetched.current) {
      fetched.current = true;
      new window.Image().src = src;
    }
    setLens({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: r.width, h: r.height });
  };
  const end = () => setLens(null);

  return (
    <LazyMotion features={domAnimation}>
      <div className={cn("relative isolate pb-[14%]", className)}>
        <m.div className="relative" animate={still || !inView ? undefined : { y: [0, -10, 0] }} transition={still || !inView ? undefined : { duration: 6, ease: "easeInOut", repeat: Infinity }}>
          <div
            ref={box}
            onPointerEnter={(e) => e.pointerType === "mouse" && move(e)}
            onPointerMove={(e) => (e.pointerType === "mouse" || lens) && move(e)}
            onPointerLeave={(e) => e.pointerType === "mouse" && end()}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse" || !src) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              move(e);
            }}
            onPointerUp={(e) => e.pointerType !== "mouse" && end()}
            onPointerCancel={end}
            className={cn(
              "relative aspect-[4/5] overflow-hidden bg-surface shadow-[0_2px_4px_rgba(0,0,0,0.08),0_40px_60px_-24px_rgba(0,0,0,0.35)]",
              src && "touch-pan-y [@media(pointer:fine)]:cursor-zoom-in",
            )}
          >
            <ProductImage image={image} sizes={sizes} priority={priority} className="size-full object-cover" />
            <AnimatePresence>
              {lens && src ? (
                <m.span
                  aria-hidden
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: still ? 0 : 0.22 }}
                  className="pointer-events-none absolute size-36 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border border-background bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.35)] sm:size-44"
                  style={{ left: `${lens.x * 100}%`, top: `${lens.y * 100}%` }}
                >
                  {/* The photo at LOUPE_ZOOM times the box, cropped like the photo under it, so the leather lines up. */}
                  <span
                    className="absolute top-1/2 left-1/2 bg-cover bg-center bg-no-repeat"
                    style={{ width: lens.w * LOUPE_ZOOM, height: lens.h * LOUPE_ZOOM, backgroundImage: `url("${src}")`, transform: loupeShift(lens.x, lens.y, lens.w, lens.h) }}
                  />
                </m.span>
              ) : null}
            </AnimatePresence>
          </div>
        </m.div>
        {/* The reflection: the same photo upside down, fading into the floor, and the soft floor shadow under it. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-[6%] bottom-0 h-[14%] overflow-hidden opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_85%)] dark:opacity-20">
          <div className="aspect-[4/5] -scale-y-100 blur-[2px]">
            <ProductImage image={{ ...image, alt: "" }} sizes={sizes} className="size-full object-cover" />
          </div>
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-[14%] bottom-[11%] -z-10 h-6 rounded-[50%] bg-ink/20 blur-xl" />
      </div>
    </LazyMotion>
  );
}
