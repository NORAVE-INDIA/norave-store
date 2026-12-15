"use client";

import { type ReactNode, useLayoutEffect, useRef, useState, ViewTransition } from "react";

import { productSlugHere, track } from "@/lib/analytics/track";

import { FloatingStage } from "@/components/shared/floating-stage";
import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Img } from "@/lib/api/products";
import { cn } from "@/lib/utils";
import { useLarge } from "@/lib/use-wide";

const MAIN = "(min-width: 1024px) 50vw, 100vw";
const THUMB = "96px";

type Props = {
  images: Img[];
  name: string;
  /** The new store's look: a class for every photo's frame, full width swipes with dots, and buttons over the photo. */
  photo?: string;
  slide?: string;
  dots?: boolean;
  overlay?: React.ReactNode;
  /** The new store's photo move: the name the first photo shares with the card it grew from. */
  morph?: string;
  /** The photo to open on, from 0. */
  start?: number;
};

/** Phone: swipe through every photo. Desktop: one large photo floating above the page, with a loupe, and thumbnails below. */
export function ProductGallery({ images, name, photo = "bg-surface", slide = "w-[88%]", dots = false, overlay = null, morph, start = 0 }: Props) {
  const [active, setActive] = useState(start);
  // One photo only carries the name, the one on screen: the first swipe on a phone, the first stage on a computer.
  // None until the page wakes, so the name is never moved from one photo to the other.
  const large = useLarge();
  const lead = (node: ReactNode, here: boolean) =>
    morph ? (
      <ViewTransition name={here ? morph : undefined} share="morph" default="none">
        {node}
      </ViewTransition>
    ) : (
      node
    );
  // The photo in view on a phone, for the dots: set once per move, not per scroll frame.
  const [swiped, setSwiped] = useState(start);
  // Each photo the shopper moves to counts once per move: by swiping on phones, by thumbnail on desktop.
  const shown = useRef(start);
  const swipes = useRef<HTMLUListElement>(null);
  // Opened on a later photo: the swipes start there too, before the first paint.
  useLayoutEffect(() => {
    const first = swipes.current?.firstElementChild;
    if (start > 0 && swipes.current && first instanceof HTMLElement) swipes.current.scrollLeft = start * (first.offsetWidth + 8);
  }, [start]);
  const frame = useRef(0);
  const saw = (i: number) => {
    if (i === shown.current) return;
    shown.current = i;
    setSwiped(i);
    track("photo_swipe", { slug: productSlugHere(), index: i });
  };
  const onSwipe = (e: React.UIEvent<HTMLUListElement>) => {
    const list = e.currentTarget;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const first = list.firstElementChild;
      const step = first instanceof HTMLElement ? first.offsetWidth + 8 : list.clientWidth;
      saw(Math.round(list.scrollLeft / Math.max(1, step)));
    });
  };
  // The buttons over the photo (the new store's heart and Share), at its top corner.
  const over = overlay ? <div className="absolute top-3 right-3 z-10 flex gap-2">{overlay}</div> : null;
  const withAlt = images.map((img, i) => ({ ...img, alt: img.alt || `${name}, photo ${i + 1}` }));
  if (withAlt.length === 0) return <div className={cn("relative aspect-[4/5] w-full", photo)}>{over}</div>;
  const current = withAlt[Math.min(active, withAlt.length - 1)];

  return (
    <div>
      <div className="relative lg:hidden">
        <ul
          ref={swipes}
          aria-label={`${name} photos`}
          onScroll={onSwipe}
          className={cn(
            "-mx-(--gutter) flex snap-x snap-mandatory list-none gap-2 overflow-x-auto px-(--gutter)",
            // With dots to show the place, the scroll bar is only a line under the photo.
            dots && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )}
        >
          {withAlt.map((img, i) => (
            <li key={i} className={cn("shrink-0 snap-center", slide)}>
              {lead(
                <div className={cn("aspect-[4/5] overflow-hidden", photo)}>
                  <ProductImage image={img} sizes={MAIN} eager={i === 0} className="size-full object-cover" />
                </div>,
                i === 0 && large === false,
              )}
            </li>
          ))}
        </ul>
        {over}
        {/* Which photo is in view: shown, not read aloud, as each photo already says its number. */}
        {dots && withAlt.length > 1 ? (
          <div aria-hidden className="mt-3 flex justify-center gap-1.5">
            {withAlt.map((_, i) => (
              <span key={i} className={cn("h-1.5 rounded-full transition-[width,background-color] duration-(--duration-base) motion-reduce:transition-none", i === swiped ? "w-5 bg-foreground" : "w-1.5 bg-border-strong")} />
            ))}
          </div>
        ) : null}
      </div>
      <div className="relative hidden lg:block">
        {lead(<FloatingStage key={active} image={current} sizes={MAIN} priority={active === 0} />, active === 0 && large === true)}
        {over}
        {withAlt.length > 1 ? (
          <ul className="mt-3 flex list-none flex-wrap gap-3">
            {withAlt.map((img, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-label={`Show photo ${i + 1} of ${withAlt.length}`}
                  aria-current={i === active}
                  onClick={() => {
                    setActive(i);
                    saw(i);
                  }}
                  className={cn(
                    "block size-24 overflow-hidden border bg-surface transition-opacity duration-(--duration-base) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none v2:rounded-inner",
                    i === active ? "border-foreground" : "border-transparent opacity-70 hover:opacity-100",
                  )}
                >
                  <ProductImage image={{ ...img, alt: "" }} sizes={THUMB} className="size-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
