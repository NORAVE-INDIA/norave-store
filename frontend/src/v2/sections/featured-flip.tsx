"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Photo } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { ease } from "../motion";

/** The photo is about half the page wide from 768px, where the split starts, and the whole width below. */
const SIZES = "(min-width: 768px) 52vw, 100vw";

/** The photos the back of the card shows: whole rows of three, at most nine. Fewer than three shows no back. */
export function gridPhotos(photos: readonly Photo[]): Photo[] {
  return photos.slice(0, Math.floor(Math.min(photos.length, 9) / 3) * 3);
}

const FACE = "absolute inset-0 overflow-hidden rounded-card bg-surface shadow-lift [backface-visibility:hidden]";
const ROWS = ["", "grid-rows-1", "grid-rows-2", "grid-rows-3"];

/**
 * The featured piece's photo. With a mouse it turns over on hover to show its photos three by three (owner, 15 Dec
 * 2026); on a phone, or with fewer than three photos, it stays the one photo. With reduced motion it swaps at once.
 */
export function FeaturedFlip({ image, name, grid }: { image: Photo; name: string; grid: Photo[] }) {
  const still = useReducedMotion() ?? false;
  const front = (
    <ProductImage
      image={{ ...image, alt: image.alt || name }}
      sizes={SIZES}
      className="size-full object-cover transition-transform duration-700 ease-out motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.03]"
    />
  );
  if (grid.length < 3) return <div className="aspect-[4/5] overflow-hidden rounded-card bg-surface shadow-lift">{front}</div>;
  return (
    <LazyMotion features={domAnimation}>
      <m.div initial="rest" animate="rest" whileHover="turned" className="relative aspect-[4/5] [perspective:1800px]">
        <m.div
          variants={{ rest: { rotateY: 0 }, turned: { rotateY: 180 } }}
          transition={still ? { duration: 0 } : { duration: 0.6, ease: ease.inOut }}
          className="relative size-full [transform-style:preserve-3d]"
        >
          <div className={FACE}>{front}</div>
          <div aria-hidden className={cn(FACE, "grid grid-cols-3 gap-1.5 p-1.5 [transform:rotateY(180deg)]", ROWS[grid.length / 3])}>
            {grid.map((p, i) => (
              <ProductImage key={i} image={{ ...p, alt: "" }} sizes="17vw" className="size-full rounded-inner object-cover" />
            ))}
          </div>
        </m.div>
      </m.div>
    </LazyMotion>
  );
}
