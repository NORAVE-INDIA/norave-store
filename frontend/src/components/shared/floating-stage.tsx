"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useInView, useReducedMotion } from "motion/react";
import { type PointerEvent, useEffect, useRef, useState } from "react";

import { LoupeLens, preloadLoupePhoto } from "@/components/shared/loupe-lens";
import { ChangingPhoto } from "@/components/shared/changing-photo";
import type { ProductImage as Img } from "@/lib/api/products";
import { throughStore } from "@/lib/media-url";
import { loupeZoom, type LoupeView } from "@/lib/upscale/loupe-upscaler";
import { cn } from "@/lib/utils";

/** The most the loupe magnifies; a photo without the detail for it gets less (see loupeZoom). */
export const LOUPE_ZOOM = 2.4;

function largest(image: Img) {
  return [...image.sources].sort((a, b) => b.width - a.width)[0] ?? null;
}

/** The largest version of a photo, for the loupe to read the leather from. */
export function largestSource(image: Img): string | null {
  return largest(image)?.src ?? null;
}

/**
 * The shift that puts point (x, y) of the photo, 0 to 1, in the middle of the loupe. The zoomed photo is `zoom` times
 * the box (width w, height h), placed with its top left corner at the loupe's centre, then moved back by this.
 */
export function loupeShift(x: number, y: number, w: number, h: number, zoom: number): string {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return `translate(${(-clamp(x) * w * zoom).toFixed(1)}px, ${(-clamp(y) * h * zoom).toFixed(1)}px)`;
}

type Props = {
  image: Img;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** Turn the loupe off, for example where the photo is a link. */
  loupe?: boolean;
  /** A file of this photo already in the browser, shown until its own is in (ProductImage). */
  ready?: string;
  /** The photo now asked for comes before the one on show. */
  back?: boolean;
};

/**
 * A product photo that floats above the page on a soft shadow, with a faint reflection under it. Hold it (press,
 * or point with a mouse) and a round loupe follows the finger or cursor, showing the leather close up.
 */
export function FloatingStage({ image, sizes, priority, className, loupe = true, ready, back }: Props) {
  const still = useReducedMotion() ?? false;
  const box = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<LoupeView | null>(null);
  const best = loupe ? largest(image) : null;
  // Read through the store's own address when it can, so the loupe's upscaler may read the photo's pixels.
  const src = best ? (throughStore(best.src) ?? best.src) : null;
  const inView = useInView(box);
  // The large photo once decoded: the loupe opens only then, so it is never an empty circle over the photo (owner,
  // 17 Dec 2026: opened from the home page, a dark circle sat on the photo while the large file came in).
  const [sharp, setSharp] = useState<string | null>(null);

  // The large photo is fetched and decoded as soon as the stage is on screen, so the first loupe is never blank.
  useEffect(() => {
    if (!src || !inView) return;
    let live = true;
    preloadLoupePhoto(src)
      .then(() => live && setSharp(src))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [src, inView]);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !src || !best) return;
    const nh = (best.width * image.height) / Math.max(1, image.width);
    const zoom = loupeZoom(r.width, r.height, best.width, nh, Math.min(2, window.devicePixelRatio || 1), LOUPE_ZOOM);
    setLens({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: r.width, h: r.height, zoom });
  };
  const end = () => setLens(null);

  return (
    <LazyMotion features={domAnimation}>
      <div className={cn("relative isolate pb-[14%]", className)}>
        <m.div className="relative" animate={still || !inView ? undefined : { y: [0, -10, 0] }} transition={still || !inView ? undefined : { duration: 6, ease: "easeInOut", repeat: Infinity }}>
          <div
            ref={box}
            // A move opens it, not the mouse simply being there, as it is when a click on another page opened this one.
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
              "relative aspect-[4/5] overflow-hidden bg-surface v2:rounded-card shadow-[0_2px_4px_rgba(0,0,0,0.08),0_40px_60px_-24px_rgba(0,0,0,0.35)]",
              src && "touch-pan-y [@media(pointer:fine)]:cursor-zoom-in",
            )}
          >
            <ChangingPhoto image={image} sizes={sizes} priority={priority} ready={ready} back={back} className="size-full object-cover" />
            <AnimatePresence>
              {lens && src && sharp === src ? (
                <m.span
                  aria-hidden
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: still ? 0 : 0.22 }}
                  className="pointer-events-none absolute size-36 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border border-background bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.35)] sm:size-44"
                  style={{ left: `${lens.x * 100}%`, top: `${lens.y * 100}%` }}
                >
                  {/* The photo magnified and cropped like the photo under it, so the leather lines up, then sharpened. */}
                  <LoupeLens src={src} view={lens} shift={loupeShift(lens.x, lens.y, lens.w, lens.h, lens.zoom)} />
                </m.span>
              ) : null}
            </AnimatePresence>
          </div>
        </m.div>
        {/* The reflection: the same photo upside down, fading into the floor, and the soft floor shadow under it. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-[6%] bottom-0 h-[14%] overflow-hidden opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_85%)] dark:opacity-20">
          <div className="relative aspect-[4/5] -scale-y-100 overflow-hidden blur-[2px] v2:rounded-card">
            <ChangingPhoto image={{ ...image, alt: "" }} sizes={sizes} soft className="size-full object-cover" />
          </div>
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-[14%] bottom-[11%] -z-10 h-6 rounded-[50%] bg-ink/20 blur-xl" />
      </div>
    </LazyMotion>
  );
}
