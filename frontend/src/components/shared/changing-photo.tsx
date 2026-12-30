"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Img } from "@/lib/api/products";
import { ownCopy } from "@/lib/media-url";
import { type Burn, changePhoto, createBurn } from "@/lib/photo-burn/burn";

const same = (a: Img, b: Img) => a.sources[0].src === b.sources[0].src;

/** The canvas a change is drawn on: over the photo, under everything else in its frame. */
export const BURN_CANVAS = "pointer-events-none absolute inset-0 size-full";

type Props = {
  image: Img;
  sizes: string;
  className?: string;
  /** For the first photo only: loaded first, and its small file already here. */
  priority?: boolean;
  ready?: string;
  /** The photo now asked for comes before the one on show. */
  back?: boolean;
  /** Only a soft fade, for a photo that is itself an effect. */
  soft?: boolean;
};

/** One photo in a frame. Given another, the new one burns through it; the frame around it needs a position. */
export function ChangingPhoto({ image, sizes, className, priority, ready, back = false, soft = false }: Props) {
  const [shown, setShown] = useState(image);
  const canvas = useRef<HTMLCanvasElement>(null);
  const burn = useRef<Burn | null>(null);
  const [first] = useState(image);

  // The change under way, by the file of the photo it brings.
  const going = useRef<{ to: string; drop: () => void } | null>(null);

  useLayoutEffect(() => {
    const el = canvas.current;
    const to = image.sources[0].src;
    if (!el || going.current?.to === to) return;
    if (going.current) {
      going.current.drop();
      going.current = null;
      // Back to the photo already underneath: it burns on to it.
      if (same(image, shown)) burn.current?.land();
    }
    if (same(image, shown)) return;
    burn.current ??= createBurn(el);
    const photo = () => el.parentElement?.querySelector("img") ?? null;
    const change = changePhoto(burn.current, { old: photo, oldSmall: shown.sources[0].src, small: to, back, covered: () => setShown(image), next: photo, soft });
    going.current = { to, drop: change.drop };
  }, [image, shown, back, soft]);
  useEffect(
    () => () => {
      going.current?.drop();
      going.current = null;
      burn.current?.clear();
    },
    [],
  );

  const now = same(image, shown) ? image : shown;
  const opening = same(now, first);
  return (
    <>
      <ProductImage key={now.sources[0].src} image={now} sizes={sizes} priority={opening && priority} ready={opening ? ready : ownCopy(now)} own className={className} />
      <canvas ref={canvas} hidden aria-hidden className={BURN_CANVAS} />
    </>
  );
}
