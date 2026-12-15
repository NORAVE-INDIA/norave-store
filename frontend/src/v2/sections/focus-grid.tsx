"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";

import type { ProductImage } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { ease } from "../motion";

/*
 * Adapted from the Focus Grid on 21st.dev (reacthive): the column and row under the pointer open up while the rest
 * give way. Kept to the lens itself: no panning, wheel or keys, since it sits inside a link that opens the piece.
 */

const ROOT_2PI = Math.sqrt(2 * Math.PI);

/** The lens closed (the middle tile fills nearly the whole frame) and open (an even grid with a soft lens). */
const SHUT = { strength: 120, reach: 0.15 };
const OPEN = { strength: 2.2, reach: 0.6 };

/** The error function (Abramowitz and Stegun 7.1.26, accurate to 1.5e-7). */
function erf(x: number) {
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return Math.sign(x) * y;
}

/**
 * One axis of the lens: `n` even tracks stretched by a bump centred on `c`, so the tracks near it grow, the others
 * shrink, and together they still fill `size`. Gives where grid line `u` lands, in pixels.
 */
export function axis(n: number, c: number, strength: number, reach: number, size: number) {
  const bump = (u: number) => strength * reach * ROOT_2PI * 0.5 * (1 + erf((u - c) / (reach * Math.SQRT2)));
  const start = bump(0);
  const total = n + bump(n) - start;
  return (u: number) => ((u + bump(u) - start) / total) * size;
}

/** Where to centre the lens so its middle lands right under the pointer at `px` (found by halving). */
function centreFor(px: number, n: number, strength: number, reach: number, size: number) {
  let lo = 0;
  let hi = n;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (axis(n, mid, strength, reach, size)(mid) < px) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The file a tile loads: the first at least 640 wide, sharp in the open tile without the largest download. */
function tileSource(photo: ProductImage): string {
  return (photo.sources.find((s) => s.width >= 640) ?? photo.sources[photo.sources.length - 1]).src;
}

/** The first photo goes in the middle tile, where the lens rests, and the rest follow it in order. */
export function centred<T>(photos: readonly T[], columns: number, rows: number): T[] {
  return photos.map((_, i) => photos[photoOfTile(i, photos.length, columns, rows)]);
}

/** Which of the photos tile `i` shows (the undoing of centred), so a click opens that one. */
export function photoOfTile(i: number, count: number, columns: number, rows: number): number {
  const mid = Math.floor(rows / 2) * columns + Math.floor(columns / 2);
  return (((i - mid) % count) + count) % count;
}

/**
 * Laid over the featured photo on a computer. Unseen until the mouse comes onto it: then the main photo (the middle
 * tile) opens out into an even grid of the piece's photos, and the column and row under the mouse grow while the rest
 * give way. A click opens the piece on the photo under the mouse. When the mouse leaves it folds back into the one photo and fades. Photos load only where a mouse can
 * hover, so a phone never downloads them. Hidden from screen readers (the link around it names the piece). Every frame
 * moves tiles by transform alone, so nothing is laid out again while it eases.
 */
export function FocusGrid({
  photos,
  href,
  columns,
  rows,
  gap = 4,
  className,
}: {
  photos: readonly ProductImage[];
  /** The piece's page; a click adds the photo, ?photo=3. */
  href: string;
  columns: number;
  rows: number;
  gap?: number;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const tiles = useRef<(HTMLDivElement | null)[]>([]);
  const items = useMemo(() => centred(photos, columns, rows), [photos, columns, rows]);
  const still = useReducedMotion() ?? false;
  const [open, setOpen] = useState(false);
  const router = useRouter();

  // A plain click opens the piece on the photo under the mouse; a click to open a new tab keeps the link's own way.
  const onClick = (e: MouseEvent) => {
    // Shut, the grid shows only the main photo, so the link opens the piece as it is (a tap on a touch laptop too).
    if (!open || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const i = tiles.current.findIndex((t) => {
      const r = t?.getBoundingClientRect();
      return !!r && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
    });
    const photo = i < 0 ? 0 : photoOfTile(i, photos.length, columns, rows);
    if (photo === 0) return;
    e.preventDefault();
    router.push(`${href}?photo=${photo + 1}`);
  };

  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined" || typeof IntersectionObserver === "undefined") return;
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    // Photos load here, never in the page's HTML, so a phone never fetches them, and only once the piece is near the
    // screen, so they never hold up the top of the page.
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        near.disconnect();
        tiles.current.forEach((tile, i) => {
          const img = tile?.firstElementChild as HTMLImageElement | null;
          if (img && !img.src) img.src = tileSource(items[i]);
        });
      },
      { rootMargin: "300px" },
    );
    near.observe(el);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // t: how open the lens is, 0 shut to 1 open.
    const st = { w: 0, h: 0, cx: columns / 2, cy: rows / 2, px: -1, py: -1, t: 0, sized: false };
    // Each photo keeps one size, enough to cover the whole frame, and is scaled down to cover its own tile.
    const media = items.map(() => ({ w: 0, h: 0 }));
    let frame = 0;
    let running = false;
    let last = 0;

    const size = () => {
      const bw = st.w / columns;
      const bh = st.h / rows;
      tiles.current.forEach((tile, i) => {
        if (!tile) return;
        // Sizes and positions are worked out here each frame, so they go in style; no class can hold them.
        tile.style.width = `${bw}px`;
        tile.style.height = `${bh}px`;
        const a = items[i].width / items[i].height;
        const w = a > st.w / st.h ? st.h * a : st.w;
        media[i] = { w, h: w / a };
        const img = tile.firstElementChild as HTMLElement | null;
        if (img) {
          img.style.width = `${w}px`;
          img.style.height = `${w / a}px`;
        }
      });
      st.sized = true;
    };

    /** Draws one frame; true while anything is still easing. */
    const draw = (dt: number) => {
      if (!st.w || !st.h) return false;
      if (!st.sized) size();
      const inside = st.px >= 0;
      const lerp = (rate: number) => (reduced ? 1 : 1 - Math.pow(1 - rate, dt * 60));
      const tt = inside ? 1 : 0;
      st.t += (tt - st.t) * lerp(0.09);
      if (Math.abs(tt - st.t) < 1e-3) st.t = tt;
      const strength = SHUT.strength + (OPEN.strength - SHUT.strength) * st.t;
      const reach = SHUT.reach + (OPEN.reach - SHUT.reach) * st.t;
      const tcx = inside ? centreFor(st.px, columns, strength, reach, st.w) : columns / 2;
      const tcy = inside ? centreFor(st.py, rows, strength, reach, st.h) : rows / 2;
      const k = lerp(0.14);
      st.cx += (tcx - st.cx) * k;
      st.cy += (tcy - st.cy) * k;
      const bw = st.w / columns;
      const bh = st.h / rows;
      const X = axis(columns, st.cx, strength, reach, st.w);
      const Y = axis(rows, st.cy, strength, reach, st.h);
      const g = gap * st.t;
      tiles.current.forEach((tile, i) => {
        if (!tile) return;
        const a = i % columns;
        const b = Math.floor(i / columns);
        // Half the gap on each side, none at the outer edge, so the grid fills the frame.
        const x0 = X(a) + (a ? g / 2 : 0);
        const x1 = X(a + 1) - (a < columns - 1 ? g / 2 : 0);
        const y0 = Y(b) + (b ? g / 2 : 0);
        const y1 = Y(b + 1) - (b < rows - 1 ? g / 2 : 0);
        const tw = Math.max(0.01, x1 - x0);
        const th = Math.max(0.01, y1 - y0);
        const sx = tw / bw;
        const sy = th / bh;
        tile.style.transform = `translate3d(${x0}px, ${y0}px, 0) scale(${sx}, ${sy})`;
        const md = media[i];
        const img = tile.firstElementChild as HTMLElement | null;
        if (img && md.w) {
          // Cover the tile from its middle, undoing the tile's own stretch.
          const cover = Math.max(tw / md.w, th / md.h);
          img.style.transform = `translate3d(${bw / 2}px, ${bh / 2}px, 0) scale(${cover / sx}, ${cover / sy}) translate3d(${-md.w / 2}px, ${-md.h / 2}px, 0)`;
        }
      });
      return st.t !== tt || Math.abs(tcx - st.cx) > 1e-3 || Math.abs(tcy - st.cy) > 1e-3;
    };

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (draw(dt)) frame = requestAnimationFrame(tick);
      else running = false;
    };
    const wake = () => {
      if (running) return;
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      st.px = e.clientX - r.left;
      st.py = e.clientY - r.top;
      setOpen(true);
      wake();
    };
    const onLeave = () => {
      st.px = st.py = -1;
      setOpen(false);
      wake();
    };
    const ro = new ResizeObserver(() => {
      st.w = el.clientWidth;
      st.h = el.clientHeight;
      st.sized = false;
      wake();
    });
    ro.observe(el);
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      near.disconnect();
      ro.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [items, columns, rows, gap]);

  return (
    <LazyMotion features={domAnimation}>
      <m.div
        ref={root}
        aria-hidden
        initial={false}
        onClick={onClick}
        animate={{ opacity: open ? 1 : 0 }}
        // In quickly so the photo seems to open; out after the fold has mostly closed.
        transition={still ? { duration: 0 } : open ? { duration: 0.2, ease: ease.out } : { duration: 0.3, delay: 0.25, ease: ease.out }}
        className={cn("overflow-hidden", className)}
      >
        {items.map((_, i) => (
          <div
            key={i}
            ref={(node) => {
              tiles.current[i] = node;
            }}
            className="absolute top-0 left-0 origin-top-left overflow-hidden bg-muted"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- the lens sizes and scales the picture itself */}
            <img
              alt=""
              draggable={false}
              decoding="async"
              className="absolute top-0 left-0 max-w-none origin-top-left"
            />
          </div>
        ))}
      </m.div>
    </LazyMotion>
  );
}
