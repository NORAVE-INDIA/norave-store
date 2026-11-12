"use client";

import { domAnimation, LazyMotion, m, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as ImageData } from "@/lib/api/products";
import { cn } from "@/lib/utils";

type Props = {
  image: ImageData;
  /** A second photo that fades in on hover or focus. */
  hover?: ImageData | null;
  sizes: string;
  className?: string;
};

/**
 * A photo in a frame that drifts a little slower than the page as it scrolls,
 * so it has depth, and breathes a touch larger on hover. Still for people who
 * ask for less motion.
 */
export function ParallaxImage({ image, hover, sizes, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], ["-7%", "7%"]);
  return (
    <LazyMotion features={domAnimation}>
      <div ref={ref} className={cn("relative overflow-hidden bg-surface", className)}>
        <m.div className="absolute -inset-y-[8%] inset-x-0" style={still ? undefined : { y }}>
          <ProductImage image={image} sizes={sizes} className="size-full object-cover transition-transform duration-[1400ms] ease-(--ease-soft) group-hover:scale-[1.04] motion-reduce:transition-none" />
          {hover ? (
            <ProductImage
              image={{ ...hover, alt: "" }}
              sizes={sizes}
              className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-(--duration-slow) ease-(--ease-soft) group-focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:group-hover:opacity-100"
            />
          ) : null}
        </m.div>
      </div>
    </LazyMotion>
  );
}
