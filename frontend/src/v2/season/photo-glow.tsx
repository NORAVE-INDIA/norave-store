"use client";

import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Photo } from "@/lib/api/products";
import { useGlow } from "@/lib/season-look";
import { ease } from "@/v2/motion";

/**
 * The lamp behind a piece's photo (W4): the photo's own colours, out of focus and warmed by the season's light, so a
 * white photo glows gold instead of grey. It changes with the photo.
 */
export function PhotoGlow({ image }: { image: Photo }) {
  const lit = useGlow("product") !== null;
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {lit ? (
          <m.div
            key={image.sources[0].src}
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.7, ease: ease.out } }}
            exit={{ opacity: 0, transition: { duration: 0.45, ease: ease.inOut } }}
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 aspect-[4/5] opacity-90 blur-2xl print:hidden"
          >
            <ProductImage image={{ ...image, alt: "" }} sizes="96px" className="size-full rounded-card object-cover" />
            <div className="absolute inset-0 rounded-card bg-(--season-light) mix-blend-multiply" />
          </m.div>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
