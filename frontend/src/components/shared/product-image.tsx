"use client";

import Image, { type ImageLoaderProps } from "next/image";

import type { ProductImage as ProductImageData } from "@/lib/api/products";

type Source = ProductImageData["sources"][number];

/** The smallest source at least as wide as wanted, else the widest one. Sources are ascending by width. */
export function pickSource(sources: Source[], width: number): Source {
  return sources.find((s) => s.width >= width) ?? sources[sources.length - 1];
}

function makeLoader(sources: Source[]) {
  return ({ width }: ImageLoaderProps) => pickSource(sources, width).src;
}

type Props = {
  image: ProductImageData;
  sizes: string;
  priority?: boolean;
  className?: string;
};

/** A photo from the API: the real size, the alt text from Mission Control, and the closest ready made file. */
export function ProductImage({ image, sizes, priority, className }: Props) {
  return (
    <Image
      src={image.sources[image.sources.length - 1].src}
      loader={makeLoader(image.sources)}
      alt={image.alt}
      width={image.width}
      height={image.height}
      sizes={sizes}
      priority={priority}
      className={className}
    />
  );
}
