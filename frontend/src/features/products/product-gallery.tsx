"use client";

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState, ViewTransition } from "react";
import { preload } from "react-dom";

import { productSlugHere, track } from "@/lib/analytics/track";
import { type Burn, calm, changePhoto, createBurn } from "@/lib/photo-burn/burn";

import { BURN_CANVAS, ChangingPhoto } from "@/components/shared/changing-photo";
import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Img } from "@/lib/api/products";
import { ownCopy } from "@/lib/media-url";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { cn } from "@/lib/utils";
import { useLarge } from "@/lib/use-wide";

const MAIN = `(min-width: 1024px) 50vw, ${FULL_WIDTH}`;

/** Slides the row or column of small photos, never the page, until this one stands in the middle. */
function centre(row: HTMLElement | null, i: number, glide: boolean) {
  const thumb = row?.children[i];
  if (row && thumb instanceof HTMLElement) row.scrollTo({ left: thumb.offsetLeft - (row.clientWidth - thumb.offsetWidth) / 2, top: thumb.offsetTop - (row.clientHeight - thumb.offsetHeight) / 2, behavior: glide && !calm() ? "smooth" : "auto" });
}

type Props = {
  images: Img[];
  name: string;
  /**
   * The new store's look: a class for every photo's frame, full width swipes, and buttons over the photo. With the strip
   * the small photos stand under the swipes on a phone and beside the photo on a computer, where all of it stays in view
   * while the details scroll past; the page's layout sets --stage, the widest photo that still fits the window.
   */
  photo?: string;
  slide?: string;
  strip?: boolean;
  overlay?: React.ReactNode;
  /** The new store's photo move: the name the first photo shares with the card it grew from. */
  morph?: string;
  /** The photo to open on, from 0. */
  start?: number;
  /** A file of that photo already in the browser (the card's), shown under it until its own file is in; else its small copy. */
  ready?: string;
  /** What the photo in view sets around the whole piece: its colours over the page. Once, for either layout. */
  around?: (image: Img) => ReactNode;
};

type ThumbProps = { image: Img; label: string; current: boolean; onPick: () => void; sizes: string; /** Its size on the page. */ className: string; /** Set on a phone: true holds only its place, false brings the photo, which fades in. */ waits?: boolean };

/** A small photo that brings its large one into view. */
function Thumb({ image, label, current, onPick, sizes, className, waits }: ThumbProps) {
  const [here, setHere] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={current}
      onClick={onPick}
      className={cn(
        "group/thumb block touch-manipulation overflow-hidden border bg-card transition-[border-color] duration-(--duration-base) select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none v2:rounded-inner",
        className,
        current ? "border-foreground" : "border-transparent",
      )}
    >
      {/* The photo fades over a solid card, so the page's moving colours never tint the piece. */}
      <ProductImage
        image={{ ...image, alt: "" }}
        own
        sizes={sizes}
        onReady={waits === undefined ? undefined : () => setHere(true)}
        className={cn(
          "size-full object-cover transition-opacity duration-(--duration-base) motion-reduce:transition-none",
          !current && "opacity-70 group-hover/thumb:opacity-100",
          waits && "hidden",
          waits !== undefined && !here && "opacity-0",
        )}
      />
    </button>
  );
}

/** Phone: swipe through every photo. Desktop: one large photo standing on the page, and thumbnails below or beside it. */
export function ProductGallery({ images, name, photo = "bg-surface", slide = "w-[88%]", strip = false, overlay = null, morph, start = 0, ready, around }: Props) {
  const [active, setActive] = useState(start);
  const [back, setBack] = useState(false);
  // One photo only carries the name, the one it opened on: that swipe on a phone, that stage on a computer.
  // None until the page wakes, so the name is never moved from one photo to the other.
  const large = useLarge();
  // It is read only as the page arrives, so the layout the page woke in keeps it when the window changes width.
  const [woke, setWoke] = useState(large);
  if (woke === null && large !== null) setWoke(large);
  const lead = (node: ReactNode, here: boolean) =>
    morph ? (
      <ViewTransition name={here ? morph : undefined} share="morph" default="none">
        {node}
      </ViewTransition>
    ) : (
      node
    );
  // The photo in view on a phone, for the small photos: set once per move, not per scroll frame.
  const [swiped, setSwiped] = useState(start);
  // A tablet turned between the two layouts keeps its photo: the stage takes the one swiped to, the swipes the one picked.
  const [was, setWas] = useState(large);
  if (was !== large) {
    setWas(large);
    if (large) setActive(swiped);
  }
  // Each photo the shopper moves to counts once per move: by swiping on phones, by thumbnail on desktop.
  const shown = useRef(start);
  const swipes = useRef<HTMLUListElement>(null);
  const small = useRef<HTMLUListElement>(null);
  const column = useRef<HTMLUListElement>(null);
  // Opened on a later photo, or turned to this layout: the swipes stand on the photo in view, before the paint.
  const now = useRef(start);
  const turned = useRef(false);
  useLayoutEffect(() => {
    if (large) turned.current = true;
    const first = swipes.current?.firstElementChild;
    // On the first photo there is nothing to do, and a swipe made before the page woke is left alone.
    if ((now.current > 0 || turned.current) && swipes.current && first instanceof HTMLElement) swipes.current.scrollLeft = now.current * (first.offsetWidth + 8);
    centre(small.current, now.current, false);
    centre(column.current, now.current, false);
  }, [large]);
  useEffect(() => {
    now.current = swiped;
    centre(small.current, swiped, true);
    centre(column.current, swiped, true);
  }, [swiped]);
  // The photos to swipe to wait for the first one, so on a slow line it has the line to itself. A touch brings them at once.
  const [rest, setRest] = useState(false);
  const frame = useRef(0);
  const aim = useRef(-1);
  const cover = useRef<HTMLCanvasElement>(null);
  const burn = useRef<Burn | null>(null);
  const change = useRef<{ drop: () => void } | null>(null);
  useEffect(() => () => burn.current?.clear(), []);
  // The photo the swipes stand on, whatever is lit.
  const standing = () => {
    const list = swipes.current;
    const first = list?.firstElementChild;
    return list && first instanceof HTMLElement ? Math.round(list.scrollLeft / Math.max(1, first.offsetWidth + 8)) : 0;
  };
  // Tapping a small photo burns its large one through the one on show, and the swipes move along underneath.
  const pick = (i: number) => {
    const list = swipes.current;
    const first = list?.firstElementChild;
    if (i === swiped || !list || !cover.current || !(first instanceof HTMLElement)) return;
    change.current?.drop();
    setRest(true);
    setSwiped(i);
    const at = standing();
    aim.current = at === i ? -1 : i;
    // Back to the photo the swipes already stand on: it burns on to it.
    if (at === i) return burn.current?.land();
    const photo = (k: number) => () => list.children[k]?.querySelector("img") ?? null;
    burn.current ??= createBurn(cover.current);
    change.current = changePhoto(burn.current, {
      old: photo(at),
      oldSmall: withAlt[at].sources[0].src,
      small: withAlt[i].sources[0].src,
      back: i < at,
      covered: () => list.scrollTo({ left: i * (first.offsetWidth + 8), behavior: "auto" }),
      next: photo(i),
    });
  };
  const saw = (i: number) => {
    setSwiped(i);
    if (i === shown.current) return;
    shown.current = i;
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
      // Until the swipes stand on the one picked, it stays lit.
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
  const copy = withAlt[start] && ownCopy(withAlt[start]);
  if (!ready && copy) preload(copy, { as: "image", fetchPriority: "high" });
  const under = ready ?? copy;

  return (
    // Never as wide as the row of small photos: the row scrolls, not the page.
    // On a computer the photo is held under the header, or under the slim bar that takes its place.
    <div className={cn("min-w-0", strip && "under-header lg:sticky lg:top-[calc(max(var(--header-shown),3.85rem)+1.5rem)] lg:self-start")}>
      {around?.(large ? current : withAlt[Math.min(swiped, withAlt.length - 1)])}
      <div className="relative lg:hidden">
        <ul
          ref={swipes}
          aria-label={`${name} photos`}
          // Nothing in the row takes focus, so a keyboard scrolls it from the row itself.
          tabIndex={withAlt.length > 1 ? 0 : undefined}
          onScroll={onSwipe}
          // A finger on the photos takes over from a change a small photo started.
          onPointerDown={() => {
            setRest(true);
            if (aim.current < 0 && !burn.current?.running()) return;
            aim.current = -1;
            change.current?.drop();
            burn.current?.clear();
            saw(standing());
          }}
          // Wherever the swipes stop (the last photo may not reach its spot), the small photos follow them again.
          onScrollEnd={(e) => {
            if (aim.current < 0) return;
            aim.current = -1;
            onSwipe(e);
          }}
          // The first photo never came: the others still do.
          onErrorCapture={() => setRest(true)}
          className={cn(
            "-mx-(--gutter) flex snap-x snap-mandatory list-none gap-2 overflow-x-auto px-(--gutter)",
            // With the small photos to show the place, the scroll bar is only a line under the photo.
            strip && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )}
        >
          {withAlt.map((img, i) => (
            <li key={i} className={cn("shrink-0 snap-center", slide)}>
              {lead(
                <div className={cn("aspect-[4/5] overflow-hidden", photo)}>
                  <ProductImage
                    image={img}
                    own
                    sizes={MAIN}
                    eager={i === start}
                    // The file of its small photo below is here first, so a swipe never lands on an empty frame.
                    ready={i === start ? under : strip ? ownCopy(img) : undefined}
                    onReady={i === start ? () => setRest(true) : undefined}
                    // A lazy photo that takes no room is not loaded. Without scripts nothing would ever show it, so there it stays.
                    className={cn("size-full object-cover", i !== start && !rest && "hidden noscript:block")}
                  />
                </div>,
                i === start && woke === false,
              )}
            </li>
          ))}
        </ul>
        {strip ? <canvas ref={cover} hidden aria-hidden className={cn(BURN_CANVAS, "bottom-auto aspect-[4/5] h-auto rounded-card")} /> : null}
        {over}
        {strip && withAlt.length > 1 ? (
          <ul ref={small} className="relative -mx-(--gutter) mt-1 -mb-2 flex noscript:hidden list-none gap-1.5 overflow-x-auto px-(--gutter) py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {withAlt.map((img, i) => (
              <li key={i} className="shrink-0">
                <Thumb image={img} label={`Show photo ${i + 1} of ${withAlt.length}`} current={i === swiped} onPick={() => pick(i)} sizes="44px" className="size-11" waits={!rest} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className={cn("hidden", strip && withAlt.length > 1 ? "lg:grid lg:grid-cols-[4rem_minmax(0,var(--stage))] lg:gap-3" : "lg:block")}>
        <div className={cn("relative", strip && "max-w-(--stage)", strip && withAlt.length > 1 && "col-start-2 row-start-1")}>
          {lead(
            // Flat on the page, with no shadow or reflection: its colours already lie behind it (owner, 1 Jan 2027).
            <div className={cn("relative aspect-[4/5] overflow-hidden", photo)}>
              <ChangingPhoto image={current} sizes={MAIN} priority={active === start} ready={active === start ? under : undefined} back={back} className="size-full object-cover" />
            </div>,
            active === start && woke === true,
          )}
          {over}
        </div>
        {withAlt.length > 1 ? (
          // Beside the photo the column is only as tall as the photo, and scrolls past that.
          <div className={strip ? "relative col-start-1 row-start-1" : undefined}>
            <ul ref={column} className={cn("flex list-none", strip ? "absolute -inset-x-1 top-0 max-h-full flex-col gap-2 overflow-y-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "mt-3 flex-wrap gap-3")}>
              {withAlt.map((img, i) => (
                <li key={i} className={strip ? "shrink-0" : undefined}>
                  <Thumb
                    image={img}
                    label={`Show photo ${i + 1} of ${withAlt.length}`}
                    current={i === active}
                    onPick={() => {
                      setBack(i < active);
                      setActive(i);
                      saw(i);
                    }}
                    sizes={strip ? "64px" : "96px"}
                    className={strip ? "size-16" : "size-24"}
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
