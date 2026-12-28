"use client";

import { type ReactNode, useLayoutEffect, useRef, useState, ViewTransition } from "react";
import { preload } from "react-dom";

import { productSlugHere, track } from "@/lib/analytics/track";
import { useScrub } from "@/lib/use-scrub";

import { FloatingStage } from "@/components/shared/floating-stage";
import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Img } from "@/lib/api/products";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { cn } from "@/lib/utils";
import { useLarge } from "@/lib/use-wide";

const MAIN = `(min-width: 1024px) 50vw, ${FULL_WIDTH}`;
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
  /** A file of that photo already in the browser (the card's), shown under it until its own file is in; else its small copy. */
  ready?: string;
  /** What lies behind the photo in view: the season's light. */
  behind?: (image: Img) => ReactNode;
};

/** Phone: swipe through every photo. Desktop: one large photo floating above the page, with a loupe, and thumbnails below. */
export function ProductGallery({ images, name, photo = "bg-surface", slide = "w-[88%]", dots = false, overlay = null, morph, start = 0, ready, behind }: Props) {
  const [active, setActive] = useState(start);
  // One photo only carries the name, the one it opened on: that swipe on a phone, that stage on a computer.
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
  // The photos to swipe to wait for the first one, so on a slow line it has the line to itself. A touch brings them at once.
  const [rest, setRest] = useState(false);
  const frame = useRef(0);
  const aim = useRef(-1);
  // A finger slid along the dots (as along the rails' dots on the home page) takes the photos with it.
  const scrub = useScrub<HTMLDivElement>((i) => {
    const list = swipes.current;
    const first = list?.firstElementChild;
    if (!list || !(first instanceof HTMLElement)) return;
    aim.current = i;
    setSwiped(i);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ left: i * (first.offsetWidth + 8), behavior: still ? "auto" : "smooth" });
  });
  const saw = (i: number) => {
    if (i === shown.current) return;
    shown.current = i;
    setSwiped(i);
    track("photo_swipe", { slug: productSlugHere(), index: i });
  };
  const onSwipe = (e: React.UIEvent<HTMLUListElement>) => {
    const list = e.currentTarget;
    setRest(true);
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const first = list.firstElementChild;
      const step = first instanceof HTMLElement ? first.offsetWidth + 8 : list.clientWidth;
      const at = Math.round(list.scrollLeft / Math.max(1, step));
      // While the photos glide to a scrubbed dot, the dots stay on that dot instead of stepping back through the ones passed.
      if (aim.current >= 0) {
        if (at !== aim.current) return;
        aim.current = -1;
      }
      saw(at);
    });
  };
  // The buttons over the photo (the new store's heart and Share), at its top corner.
  const over = overlay ? <div className="absolute top-3 right-3 z-10 flex gap-2">{overlay}</div> : null;
  const withAlt = images.map((img, i) => ({ ...img, alt: img.alt || `${name}, photo ${i + 1}` }));
  if (withAlt.length === 0) return <div className={cn("relative aspect-[4/5] w-full", photo)}>{over}</div>;
  const current = withAlt[Math.min(active, withAlt.length - 1)];
  // Opened from a link, nothing of the photo is here yet: its small copy shows first, well before the sharp one on a slow line.
  const small = withAlt[start]?.sources[0].src;
  if (!ready && small) preload(small, { as: "image", fetchPriority: "high" });
  const under = ready ?? small;

  return (
    <div>
      <div className={cn("relative lg:hidden", behind && "isolate")}>
        {behind?.(withAlt[Math.min(swiped, withAlt.length - 1)])}
        <ul
          ref={swipes}
          aria-label={`${name} photos`}
          // Nothing in the row takes focus, so a keyboard scrolls it from the row itself.
          tabIndex={withAlt.length > 1 ? 0 : undefined}
          onScroll={onSwipe}
          // A finger on the photos takes over from a glide the dots started.
          onPointerDown={() => {
            aim.current = -1;
            setRest(true);
          }}
          // Wherever the glide stops (the last photo may not reach its spot), the dots follow the photos again.
          onScrollEnd={(e) => {
            if (aim.current < 0) return;
            aim.current = -1;
            onSwipe(e);
          }}
          // The first photo never came: the others still do.
          onErrorCapture={() => setRest(true)}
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
                  <ProductImage
                    image={img}
                    sizes={MAIN}
                    eager={i === start}
                    ready={i === start ? under : undefined}
                    onReady={i === start ? () => setRest(true) : undefined}
                    // A lazy photo that takes no room is not loaded. Without scripts nothing would ever show it, so there it stays.
                    className={cn("size-full object-cover", i !== start && !rest && "hidden noscript:block")}
                  />
                </div>,
                i === start && large === false,
              )}
            </li>
          ))}
        </ul>
        {over}
        {/* Which photo is in view: shown, not read aloud, as each photo already says its number. */}
        {dots && withAlt.length > 1 ? (
          <div {...scrub} aria-hidden className="mt-1 flex cursor-grab touch-pan-y justify-center select-none active:cursor-grabbing">
            {withAlt.map((_, i) => (
              // A finger wide slot around each dot, so the row is easy to catch and slide along.
              <span key={i} className="flex h-11 w-7 items-center justify-center">
                <span className={cn("h-1.5 rounded-full transition-[width,background-color] duration-(--duration-base) motion-reduce:transition-none", i === swiped ? "w-5 bg-foreground" : "w-1.5 bg-border-strong")} />
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div className={cn("relative hidden lg:block", behind && "isolate")}>
        {behind?.(current)}
        {lead(<FloatingStage key={active} image={current} sizes={MAIN} priority={active === start} ready={active === start ? under : undefined} />, active === start && large === true)}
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
