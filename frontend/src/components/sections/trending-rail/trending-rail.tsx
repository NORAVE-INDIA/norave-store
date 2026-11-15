"use client";

import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { HeadingRise } from "@/components/shared/heading-rise";
import { Skeleton } from "@/components/ui/skeleton";
import type { Trending } from "@/lib/api/trending";
import { useCanDraw3D } from "@/lib/three/can-draw-3d";
import { LoadBoundary } from "@/lib/three/load-boundary";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { RailDetail } from "./rail-detail";
import { RailStill } from "./rail-still";
import { nearest } from "./rail-layout";
import { newRailState } from "./rail-physics";

// WebGL only runs in the browser, and only after the page has painted.
const RailScene = dynamic(
  () => import("./rail-scene").then((m) => m.RailScene),
  {
    ssr: false,
    loading: () => <Skeleton className="size-full opacity-40" />,
  },
);

/** How long each piece faces you while the rail turns them by itself. */
const AUTOPLAY_MS = 2600;

/**
 * The trending rail on the home page: the products starred in Mission Control
 * hang from hooks on a rod, in 3D. Point at a piece and it turns to face you
 * while its neighbours swing aside; drag it along the rod and it springs back;
 * click it to lift it off and see it closer. On a phone the rail is a strip to
 * swipe, a first tap faces a piece and a second opens it. Keyboard: Tab to the
 * rail, arrows to move, Enter to open, Escape to put it back.
 */
export function TrendingRail({ rail }: { rail: Trending }) {
  const items = rail.items;
  const count = items.length;
  const still = useReducedMotion() ?? false;
  const has3D = useCanDraw3D();
  // One plain object the pointer code and the 3D scene both read and write, never read while rendering.
  const state = useRef(newRailState());
  const [carousel, setCarousel] = useState(false);
  const [centre, setCentre] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [side, setSide] = useState<"right" | "bottom">("right");
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const pointer = useRef({
    id: -1,
    index: -1,
    x: 0,
    y: 0,
    moved: false,
    kind: "",
    lastX: 0,
    lastT: 0,
    v: 0,
    grab: 0,
  });

  useEffect(() => {
    state.current.still = still;
  }, [still]);

  const choose = useCallback((i: number | null) => {
    const s = state.current;
    if (i === s.active) return;
    const old = s.active;
    s.active = i;
    if (i !== null) {
      s.centre = i;
      setCentre(i);
      s.kicks[i - 1] = (s.kicks[i - 1] ?? 0) - 1.6;
      s.kicks[i + 1] = (s.kicks[i + 1] ?? 0) + 1.6;
    }
    if (old !== null) {
      s.kicks[old - 1] = (s.kicks[old - 1] ?? 0) + 0.7;
      s.kicks[old + 1] = (s.kicks[old + 1] ?? 0) - 0.7;
    }
    setActive(i);
  }, []);

  const stop = useCallback(() => setPlaying(false), []);

  const openPiece = useCallback(
    (i: number) => {
      stop();
      choose(i);
      setSide(
        window.matchMedia("(min-width: 768px)").matches ? "right" : "bottom",
      );
      setOpen(i);
    },
    [choose, stop],
  );

  // A soft brush along the rail the first time it comes into view.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let brushed = false;
    const io = new IntersectionObserver(
      ([e]) => {
        setInView(e.isIntersecting);
        if (e.isIntersecting && !brushed && !state.current.still) {
          brushed = true;
          for (let i = 0; i < count; i++)
            state.current.kicks[i] =
              (state.current.kicks[i] ?? 0) + 0.6 - i * 0.03;
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [count]);

  // The pieces take turns facing you until someone touches the rail.
  useEffect(() => {
    if (!playing || still || !inView || open !== null || count < 2) return;
    const t = window.setTimeout(
      () => choose(active === null ? 0 : (active + 1) % count),
      active === null ? 1100 : AUTOPLAY_MS,
    );
    return () => window.clearTimeout(t);
  }, [playing, still, inView, open, count, active, choose]);

  /** The point under the pointer on the rod, in scene units. */
  const sceneX = (clientX: number) => {
    const box = stage.current?.getBoundingClientRect();
    if (!box || box.width === 0) return 0;
    return ((clientX - box.left) / box.width - 0.5) * state.current.viewW;
  };
  const hit = (clientX: number) =>
    nearest(
      sceneX(clientX),
      state.current.x,
      state.current.layout.scale,
      state.current.active,
    );

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const i = hit(e.clientX);
    pointer.current = {
      id: e.pointerId,
      index: i ?? -1,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      kind: e.pointerType,
      lastX: e.clientX,
      lastT: performance.now(),
      v: 0,
      grab: i === null ? 0 : sceneX(e.clientX) - (state.current.x[i] ?? 0),
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = pointer.current;
    const s = state.current;
    if (p.id === e.pointerId) {
      const dx = e.clientX - p.x;
      if (
        !p.moved &&
        Math.abs(dx) > 6 &&
        Math.abs(dx) > Math.abs(e.clientY - p.y)
      ) {
        p.moved = true;
        stop();
        try {
          stage.current?.setPointerCapture(e.pointerId);
        } catch {
          // The pointer already ended (a very quick flick); the move still works without capture.
        }
        if (!s.layout.carousel && p.index >= 0) s.drag = p.index;
      }
      if (p.moved) {
        const now = performance.now();
        p.v =
          p.v * 0.6 +
          ((e.clientX - p.lastX) / Math.max(1, now - p.lastT)) * 0.4;
        p.lastX = e.clientX;
        p.lastT = now;
        if (s.drag >= 0) s.dragX = sceneX(e.clientX) - p.grab;
        else if (s.layout.carousel)
          s.swipe =
            (dx / Math.max(1, stage.current?.clientWidth ?? 1)) * s.viewW;
      }
      return;
    }
    if (e.pointerType !== "mouse" || s.layout.carousel || open !== null) return;
    const i = hit(e.clientX);
    if (i !== null) {
      stop();
      choose(i);
    }
  };

  const finish = (e: React.PointerEvent, cancelled: boolean) => {
    const p = pointer.current;
    if (p.id !== e.pointerId) return;
    const s = state.current;
    if (stage.current?.hasPointerCapture(e.pointerId))
      stage.current.releasePointerCapture(e.pointerId);
    pointer.current = { ...p, id: -1 };
    if (s.drag >= 0) {
      s.drag = -1;
      s.free = s.clock + 0.7;
      return;
    }
    if (p.moved && s.layout.carousel) {
      const dx = e.clientX - p.x;
      const from = s.active ?? s.centre;
      const step =
        Math.abs(dx) > 40 || Math.abs(p.v) > 0.45 ? (dx < 0 ? 1 : -1) : 0;
      s.swipe = 0;
      choose(Math.min(count - 1, Math.max(0, from + step)));
      return;
    }
    if (cancelled || p.moved || p.index < 0) return;
    stop();
    // A finger faces a piece first; a second tap (or any mouse click) opens it.
    if (p.kind !== "mouse" && s.active !== p.index) choose(p.index);
    else openPiece(p.index);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (count === 0) return;
    const from = active ?? -1;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = Math.min(count - 1, from + 1);
    else if (e.key === "ArrowLeft") next = Math.max(0, from < 0 ? 0 : from - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = count - 1;
    else if ((e.key === "Enter" || e.key === " ") && active !== null) {
      e.preventDefault();
      openPiece(active);
      return;
    } else return;
    e.preventDefault();
    stop();
    choose(next);
  };

  const current = active === null ? null : items[active];

  return (
    <section
      aria-labelledby="trending-heading"
      className="w-full overflow-x-clip py-16 md:py-24"
    >
      <div className="container-page mb-6 flex flex-col items-center gap-3 text-center md:mb-8">
        {rail.eyebrow ? (
          <p className="tracking-label text-[0.7rem] uppercase text-muted-foreground">
            {rail.eyebrow}
          </p>
        ) : null}
        <HeadingRise
          as="h2"
          id="trending-heading"
          text={rail.heading}
          className="font-luxe text-[clamp(1.75rem,3.6vw,3rem)] leading-tight font-light text-balance text-ink"
        />
      </div>
      {/* Without 3D in this browser the pieces stand in a plain row instead, and a 3D failure never takes the page
          down with it. */}
      {has3D ? (
        <div
          ref={stage}
          role="group"
          aria-roledescription="rail"
          aria-label={rail.heading}
          aria-describedby="trending-caption"
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={stop}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => finish(e, false)}
          onPointerCancel={(e) => finish(e, true)}
          onPointerLeave={(e) => {
            if (
              e.pointerType === "mouse" &&
              pointer.current.id < 0 &&
              !state.current.layout.carousel
            )
              choose(null);
          }}
          className={cn(
            "relative h-[clamp(30rem,68vw,52rem)] w-full cursor-pointer touch-pan-y select-none outline-none",
            "focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-foreground",
          )}
        >
          <LoadBoundary fallback={null}>
            <RailScene
              items={items}
              state={state}
              onLayout={setCarousel}
              className="absolute inset-0"
            />
          </LoadBoundary>
        </div>
      ) : (
        <RailStill items={items} />
      )}
      {carousel && count > 1 ? (
        <div
          className="mt-2 flex justify-center gap-1"
          role="group"
          aria-label="Pieces"
        >
          {items.map((it, i) => (
            <button
              key={it.slug}
              type="button"
              tabIndex={-1}
              aria-label={it.name}
              aria-current={(active ?? centre) === i}
              onClick={() => {
                stop();
                choose(i);
              }}
              className="flex size-11 items-center justify-center"
            >
              <span
                className={cn(
                  "h-1.5 rounded-full transition-[width,background-color] duration-(--duration-base)",
                  (active ?? centre) === i
                    ? "w-6 bg-foreground"
                    : "w-1.5 bg-foreground/25",
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
      <div
        id="trending-caption"
        aria-live="polite"
        className="mt-4 flex min-h-12 flex-col items-center gap-1 text-center"
      >
        {current ? (
          <>
            <p className="text-sm text-foreground">{current.name}</p>
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatPrice(current.price_paise)} · {active! + 1} of {count}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Point at a piece to turn it, then open it to see it closer.
          </p>
        )}
      </div>
      {/* Every piece as a plain link too, for screen readers and anyone without the 3D view. */}
      <ul className="sr-only">
        {items.map((it) => (
          <li key={it.slug}>
            <Link href={`/products/${it.slug}`} tabIndex={-1}>
              {it.name}, {formatPrice(it.price_paise)}
            </Link>
          </li>
        ))}
      </ul>
      <RailDetail
        item={open === null ? null : (items[open] ?? null)}
        index={open ?? 0}
        total={count}
        side={side}
        returnFocus={stage}
        onClose={() => setOpen(null)}
      />
    </section>
  );
}
