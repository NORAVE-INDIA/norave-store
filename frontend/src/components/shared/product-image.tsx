"use client";

import Image, { type ImageLoaderProps } from "next/image";

import type { ProductImage as ProductImageData } from "@/lib/api/products";

type Source = ProductImageData["sources"][number];

/** The smallest source at least as wide as wanted, else the widest one. Sources are ascending by width. */
export function pickSource(sources: Source[], width: number): Source {
  return sources.find((s) => s.width >= width) ?? sources[sources.length - 1];
}

/** The widest file a page photo uses. Larger files (2560) are kept for the loupe, so pages stay light. */
export const PAGE_MAX_WIDTH = 1920;

/** The files a page photo may use: none wider than PAGE_MAX_WIDTH, unless that is all there is. */
export function pageSources(sources: Source[]): Source[] {
  const fit = sources.filter((s) => s.width <= PAGE_MAX_WIDTH);
  return fit.length > 0 ? fit : sources.slice(0, 1);
}

function makeLoader(sources: Source[]) {
  const usable = pageSources(sources);
  return ({ width }: ImageLoaderProps) => pickSource(usable, width).src;
}

type Props = {
  image: ProductImageData;
  sizes: string;
  /** The main photo of the screen: preloaded, loaded at once and at high priority. */
  priority?: boolean;
  /** Loaded at once and at high priority without a preload, for the hidden twin of a preloaded photo. */
  eager?: boolean;
  className?: string;
};

/** A photo from the API: the real size, the alt text from Mission Control, and the closest ready made file. */
export function ProductImage({ image, sizes, priority, eager, className }: Props) {
  return (
    <Image
      src={pageSources(image.sources).at(-1)?.src ?? image.sources[0].src}
      loader={makeLoader(image.sources)}
      alt={image.alt}
      width={image.width}
      height={image.height}
      sizes={sizes}
      priority={priority}
      loading={eager ? "eager" : undefined}
      fetchPriority={priority || eager ? "high" : undefined}
      className={className}
    />
  );
}
