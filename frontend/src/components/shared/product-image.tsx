"use client";

import Image, { type ImageLoaderProps } from "next/image";
import { useState } from "react";

import type { ProductImage as ProductImageData } from "@/lib/api/products";
import { throughStore } from "@/lib/media-url";
import { cn } from "@/lib/utils";

type Source = ProductImageData["sources"][number];

/** The smallest source at least as wide as wanted, else the widest one. Sources are ascending by width. */
export function pickSource(sources: Source[], width: number): Source {
  return sources.find((s) => s.width >= width) ?? sources[sources.length - 1];
}

/** The widest file a page photo uses. Larger files (2560) are left alone, so pages stay light. */
export const PAGE_MAX_WIDTH = 1920;

/** The files a page photo may use: none wider than PAGE_MAX_WIDTH, unless that is all there is. */
export function pageSources(sources: Source[]): Source[] {
  const fit = sources.filter((s) => s.width <= PAGE_MAX_WIDTH);
  return fit.length > 0 ? fit : sources.slice(0, 1);
}

function makeLoader(sources: Source[], own: boolean) {
  const usable = pageSources(sources);
  return ({ width }: ImageLoaderProps) => {
    const { src } = pickSource(usable, width);
    return own ? (throughStore(src) ?? src) : src;
  };
}

/** On what a card shows over its first photo: it fades from the press of the card on, so the first photo is the one that opens. */
export const TAPPED = "group-active:opacity-0! group-active:duration-100! group-data-tapped:opacity-0! group-data-tapped:duration-100!";

type Props = {
  image: ProductImageData;
  sizes: string;
  /** The main photo of the screen: preloaded, loaded at once and at high priority. */
  priority?: boolean;
  /** Loaded at once and at high priority without a preload, for the hidden twin of a preloaded photo. */
  eager?: boolean;
  className?: string;
  /** A card's second photo, the one shown on hover: it gives way to the first once the card is tapped (CardLink). */
  second?: boolean;
  /** A file of this photo already in the browser (a card's), painted under it until its own file is in. */
  ready?: string;
  /** Loaded from the store's own address, for a photo that changes into another: only those may be drawn (photo-burn). */
  own?: boolean;
  /** Told once the photo's own file is in. */
  onReady?: () => void;
};

/** A photo from the API: the real size, the alt text from Mission Control, and the closest ready made file. */
export function ProductImage({ image, sizes, priority, eager, className, second, ready, own = false, onReady }: Props) {
  const [failed, setFailed] = useState(false);
  const through = own && !failed;
  return (
    <Image
      // The loader picks the file; src is only its key. The smallest file, so Next's check that the loader answers to
      // width never mistakes the widest file (the loader's answer at full width) for an ignored width.
      src={image.sources[0].src}
      loader={makeLoader(image.sources, through)}
      // One usable file leaves nothing to choose by width: it is used as it is.
      unoptimized={!through && pageSources(image.sources).length < 2}
      alt={image.alt}
      width={image.width}
      height={image.height}
      sizes={sizes}
      priority={priority}
      loading={eager ? "eager" : undefined}
      fetchPriority={priority || eager ? "high" : undefined}
      className={cn(className, second && TAPPED)}
      // The store's own address has a bad moment: the photo host still has the photo.
      onError={through ? () => setFailed(true) : undefined}
      // The file comes from Mission Control, so no class can hold it. It goes once the photo's own file is in, so it
      // never shows round the edge of a see through photo.
      onLoad={
        ready || onReady
          ? (e) => {
              if (ready) e.currentTarget.style.backgroundImage = "";
              onReady?.();
            }
          : undefined
      }
      style={ready ? { backgroundImage: `url("${ready}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
    />
  );
}
