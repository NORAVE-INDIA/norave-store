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

/**
 * The `sizes` of a photo as wide as the phone. A sharp phone (three dots to a point) would take the 1280 file for a
 * 390 wide screen; asked for 72.7% it takes the 960 one, over two dots to a point on every phone, about half the wait
 * on a slow line (measured 26 Dec 2026). 72.7 keeps screens from 360 to 440 wide on that one file.
 */
export const FULL_WIDTH = "(min-resolution: 2.5dppx) 72.7vw, 100vw";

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
  /** Marks a card's second photo, the one shown on hover, so a tap knows which photo was on show. */
  second?: boolean;
  /** A file of this photo already in the browser (a card's), painted under it until its own file is in. */
  ready?: string;
};

/** A photo from the API: the real size, the alt text from Mission Control, and the closest ready made file. */
export function ProductImage({ image, sizes, priority, eager, className, second, ready }: Props) {
  return (
    <Image
      // The loader picks the file; src is only its key. The smallest file, so Next's check that the loader answers to
      // width never mistakes the widest file (the loader's answer at full width) for an ignored width.
      src={image.sources[0].src}
      loader={makeLoader(image.sources)}
      // One usable file leaves nothing to choose by width: it is used as it is.
      unoptimized={pageSources(image.sources).length < 2}
      alt={image.alt}
      width={image.width}
      height={image.height}
      sizes={sizes}
      priority={priority}
      loading={eager ? "eager" : undefined}
      fetchPriority={priority || eager ? "high" : undefined}
      className={className}
      data-second={second || undefined}
      // The file comes from Mission Control, so no class can hold it. It goes once the photo's own file is in, so it
      // never shows round the edge of a see through photo.
      onLoad={ready ? (e) => (e.currentTarget.style.backgroundImage = "") : undefined}
      style={ready ? { backgroundImage: `url("${ready}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
    />
  );
}
