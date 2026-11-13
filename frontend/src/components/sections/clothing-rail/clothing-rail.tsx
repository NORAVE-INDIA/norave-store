"use client";

import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Reveal } from "@/components/shared/reveal";
import type { Trending } from "@/lib/api/trending";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { RailDetail } from "../trending-rail/rail-detail";
import { HardwareDefs, MetalRail } from "./clothing-hardware";
import { emptyParts, type PieceParts, ClothingPiece } from "./clothing-piece";
import { aim, ASPECT, clamp, footprint, hit, lambert, measure, newSim, PERSPECTIVE, push, REST, settle, SIDE_WIDTH, step, VB_H, type Layout } from "./clothing-physics";

/** How long each piece faces you while the rail turns them by itself. */
const AUTOPLAY_MS = 2600;

type Pointer = { id: number; index: number; x: number; y: number; moved: boolean; kind: string; swipe: number; lastX: number; lastT: number; v: number; grab: number };
const idle = (): Pointer => ({ id: -1, index: -1, x: 0, y: 0, moved: false, kind: "", swipe: 0, lastX: 0, lastT: 0, v: 0, grab: 0 });

/**
 * The clothing rail (S6g), the second trending rail style: the starred pieces hang side-on from leather hangers
 * and straps along a metal rail. Point at one and it turns to face you while its neighbours swing aside; drag it
 * along and it springs back; click it to lift it off and see it closer. On a phone the rail is a strip to swipe,
 * a first tap faces a piece and a second opens it. Keyboard: arrows to move, Enter to open, Escape to put back.
 */
export function ClothingRail({ rail }: { rail: Trending }) {
  const items = rail.items;
  const count = items.length;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const still = useReducedMotion() ?? false;
  const stage = useRef<HTMLDivElement>(null);
  const parts = useRef<PieceParts[]>([]);
  const sim = useRef(newSim());
  const raf = useRef(0);
  const last = useRef(0);
  const pointer = useRef<Pointer>(idle());
  const pendingOpen = useRef(-1);
  const [layout, setLayout] = useState<Layout>({ width: 0, h: 300, carousel: false });
  const [active, setActive] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const [sheetSide, setSheetSide] = useState<"right" | "bottom">("right");
  /** The piece in the middle of the swipe strip on a phone. */
  const [centre, setCentre] = useState(0);
  const sideWidths = useMemo(() => items.map((it) => (it.rail?.side ? SIDE_WIDTH.side : SIDE_WIDTH.turned)), [items]);
  // What the frame loop reads, kept current after each render without re-creating the loop.
  const live = useRef({ layout, sideWidths, still });
  useLayoutEffect(() => {
    live.current = { layout, sideWidths, still };
  }, [layout, sideWidths, still]);
  const tick = useRef<FrameRequestCallback>(() => undefined);

  const register = useCallback((i: number, p: Partial<PieceParts>) => {
    parts.current[i] = { ...(parts.current[i] ?? emptyParts()), ...p };
  }, []);

  const paint = useCallback((i: number) => {
    const s = sim.current;
    const p = parts.current[i];
    const { h } = live.current.layout;
    if (!p?.slot) return;
    const angle = s.turn[i] ?? REST;
    const e = clamp(1 - angle / REST, 0, 1);
    p.slot.style.transform = `translate3d(${((s.x[i] ?? 0) - (h * ASPECT) / 2).toFixed(2)}px,0,0)`;
    if (p.swing) p.swing.style.transform = `rotate(${(s.swing[i] ?? 0).toFixed(3)}deg)`;
    if (p.turn) {
      p.turn.style.transform = `perspective(${PERSPECTIVE}px) rotateY(${angle.toFixed(2)}deg)`;
      p.turn.style.setProperty("--shade", lambert(angle).toFixed(3));
      if (p.side) p.turn.style.opacity = clamp((e - 0.44) / 0.12, 0, 1).toFixed(3);
    }
    if (p.side) {
      p.side.style.opacity = clamp((0.56 - e) / 0.12, 0, 1).toFixed(3);
      p.side.style.transform = `perspective(${PERSPECTIVE}px) rotateY(${(Math.min(1, e * 2) * -84).toFixed(2)}deg)`;
      p.side.style.setProperty("--shade", "0.86");
    }
    if (p.tag) p.tag.style.transform = `rotate(${(-12 + (s.tag[i] ?? 0)).toFixed(2)}deg)`;
  }, []);

  useLayoutEffect(() => {
    tick.current = (now) => {
      const dt = last.current ? Math.min(0.034, (now - last.current) / 1000) : 1 / 60;
      last.current = now;
      const { layout: l, sideWidths: w } = live.current;
      const busy = step(sim.current, dt, now, l, w);
      if (!busy) settle(sim.current, now);
      for (let i = 0; i < w.length; i++) paint(i);
      raf.current = busy ? requestAnimationFrame((t) => tick.current(t)) : 0;
      if (!busy) last.current = 0;
    };
  }, [paint]);

  const kick = useCallback(() => {
    if (live.current.still) {
      settle(sim.current, Infinity);
      for (let i = 0; i < count; i++) {
        sim.current.turn[i] = sim.current.tturn[i];
        paint(i);
      }
      return;
    }
    if (!raf.current) raf.current = requestAnimationFrame((t) => tick.current(t));
  }, [count, paint]);

  const swingAt = useCallback(
    (i: number, amount: number) => {
      if (live.current.still) return;
      push(sim.current, i, amount);
      kick();
    },
    [kick],
  );

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = (w: number) => setLayout((old) => {
      const next = measure(w, live.current.sideWidths);
      return Math.abs(old.width - next.width) < 0.5 && old.h === next.h && old.carousel === next.carousel ? old : next;
    });
    fit(el.clientWidth);
    const ro = new ResizeObserver(([box]) => box && fit(box.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [count]);

  useLayoutEffect(() => {
    if (!layout.width) return;
    const front = layout.carousel ? (active ?? centre) : active;
    const first = sim.current.x.length !== count;
    aim(sim.current, layout, sideWidths, front, layout.carousel ? pointer.current.swipe : 0, first || still);
    if (first) for (let i = 0; i < count; i++) paint(i);
    kick();
  }, [layout, active, centre, count, sideWidths, still, paint, kick]);

  // The pieces brush into motion once, the first time the rail is seen.
  const brushed = useRef(false);
  useEffect(() => {
    if (!inView || !layout.width || brushed.current || still) return;
    brushed.current = true;
    const timers = items.map((_, i) => window.setTimeout(() => swingAt(i, 46 - i * 2.5), 120 + i * 55));
    return () => timers.forEach(clearTimeout);
  }, [inView, layout.width, still, items, swingAt]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e?.isIntersecting ?? false), { threshold: 0.25 });
    io.observe(el);
    const wide = window.matchMedia("(min-width: 768px)");
    const side = () => setSheetSide(wide.matches ? "right" : "bottom");
    side();
    wide.addEventListener("change", side);
    return () => {
      io.disconnect();
      wide.removeEventListener("change", side);
    };
  }, []);

  const choose = useCallback(
    (i: number | null) => {
      setActive((old) => {
        if (old === i) return old;
        if (i !== null) {
          swingAt(i - 1, -30);
          swingAt(i + 1, 30);
          setCentre(i);
        }
        if (old !== null) {
          swingAt(old - 1, 14);
          swingAt(old + 1, -14);
        }
        return i;
      });
    },
    [swingAt],
  );
  const stop = useCallback(() => setPlaying(false), []);

  // Turns the pieces to the front one by one while the rail is on screen, until someone touches it.
  useEffect(() => {
    if (!playing || still || !inView || open !== null || count === 0 || !layout.width) return;
    const t = window.setTimeout(() => choose(active === null ? 0 : (active + 1) % count), active === null ? 1100 : AUTOPLAY_MS);
    return () => clearTimeout(t);
  }, [playing, still, inView, open, count, layout.width, active, choose]);

  const at = (e: React.PointerEvent) => {
    const box = stage.current?.getBoundingClientRect();
    return box ? { x: e.clientX - box.left, y: e.clientY - box.top - railTop + 6 } : { x: -1, y: -1 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const { x, y } = at(e);
    const index = hit(sim.current, layout, sideWidths, x, y) ?? -1;
    pendingOpen.current = -1;
    pointer.current = { ...idle(), id: e.pointerId, index, x: e.clientX, y: e.clientY, kind: e.pointerType, lastX: e.clientX, lastT: performance.now() };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = pointer.current;
    const s = sim.current;
    if (p.id === e.pointerId) {
      const dx = e.clientX - p.x;
      const now = performance.now();
      if (!p.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - p.y)) {
        p.moved = true;
        stop();
        stage.current?.setPointerCapture(e.pointerId);
        if (!layout.carousel && p.index >= 0) {
          s.drag = p.index;
          p.grab = at(e).x - (s.x[p.index] ?? 0);
        }
      }
      if (!p.moved) return;
      p.v = p.v * 0.6 + ((e.clientX - p.lastX) / Math.max(1, now - p.lastT)) * 0.4;
      p.lastX = e.clientX;
      p.lastT = now;
      if (s.drag >= 0) {
        s.x[s.drag] = at(e).x - p.grab;
        s.vx[s.drag] = p.v * 1000;
        s.free = now + 900;
      } else if (layout.carousel) {
        p.swipe = dx;
        aim(s, layout, sideWidths, active ?? centre, dx, false);
      }
      kick();
      return;
    }
    if (e.pointerType !== "mouse" || layout.carousel || open !== null) return;
    const { x, y } = at(e);
    const found = hit(s, layout, sideWidths, x, y);
    // Keep the piece facing you while the pointer is still over it, even as it widens past its neighbours.
    if (active !== null && found !== active && Math.abs(x - (s.x[active] ?? 0)) < footprint(layout.h, 0, sideWidths[active]) / 2 + 14) return;
    if (found !== null) {
      stop();
      choose(found);
    }
  };

  const finish = (e: React.PointerEvent, cancelled: boolean) => {
    const p = pointer.current;
    if (p.id !== e.pointerId) return;
    const s = sim.current;
    if (stage.current?.hasPointerCapture(e.pointerId)) stage.current.releasePointerCapture(e.pointerId);
    pointer.current = { ...p, id: -1, swipe: 0 };
    if (s.drag >= 0) {
      s.drag = -1;
      s.free = performance.now() + 700;
      kick();
      return;
    }
    if (p.moved && layout.carousel) {
      const dx = e.clientX - p.x;
      const from = active ?? centre;
      const by = Math.abs(dx) > 40 || Math.abs(p.v) > 0.45 ? (dx < 0 ? 1 : -1) : 0;
      choose(clamp(from + by, 0, count - 1));
      for (let i = 0; i < count; i++) swingAt(i, clamp(-p.v * 22, -30, 30));
      return;
    }
    if (cancelled || p.moved || p.index < 0) return;
    stop();
    if (p.kind !== "mouse" && active !== p.index) choose(p.index);
    else pendingOpen.current = p.index;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    stop();
    const from = active ?? 0;
    const next = e.key === "Home" ? 0 : e.key === "End" ? count - 1 : clamp(from + (e.key === "ArrowRight" ? 1 : -1), 0, count - 1);
    choose(next);
    parts.current[next]?.slot?.focus({ preventScroll: true });
  };

  const openPiece = (i: number) => {
    stop();
    setActive(i);
    setOpen(i);
  };

  const h = layout.h;
  const boxW = h * ASPECT;
  const railTop = Math.round(h * 0.07) + 10;
  const radius = Math.max(3, Math.round((4.6 / VB_H) * h * 10) / 10);
  const current = active === null ? null : items[active];
  const middle = active ?? centre;

  return (
    <section aria-labelledby="clothing-rail-heading" className="py-16 md:py-24">
      <HardwareDefs uid={uid} />
      <Reveal className="container-page mb-6 flex flex-col items-center gap-3 text-center md:mb-8">
        {rail.eyebrow ? <p className="tracking-label text-[0.7rem] uppercase text-muted-foreground">{rail.eyebrow}</p> : null}
        <h2 id="clothing-rail-heading" className="font-luxe text-[clamp(1.75rem,3.6vw,3rem)] leading-tight font-light text-balance text-ink">
          {rail.heading}
        </h2>
      </Reveal>
      <div
        ref={stage}
        role="group"
        aria-roledescription="clothing rail"
        aria-label={rail.heading}
        aria-describedby={`${uid}-caption`}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finish(e, false)}
        onPointerCancel={(e) => finish(e, true)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && pointer.current.id < 0 && !layout.carousel) choose(null);
        }}
        className="relative w-full touch-pan-y overflow-x-clip select-none"
        style={{ height: Math.round(railTop + h + h * 0.05 + 12) }}
      >
        <MetalRail top={railTop} radius={radius} />
        {items.map((it, i) => (
          <button
            key={it.slug}
            ref={(n) => register(i, { slot: n })}
            type="button"
            tabIndex={i === (active ?? 0) ? 0 : -1}
            aria-label={`${it.name}, ${formatPrice(it.price_paise)}`}
            aria-pressed={active === i}
            onFocus={() => {
              if (pointer.current.id < 0) {
                stop();
                choose(i);
              }
            }}
            onClick={(e) => {
              const pending = pendingOpen.current;
              pendingOpen.current = -1;
              if (e.detail === 0 || pending === i) openPiece(i);
            }}
            className={cn("absolute left-0 cursor-pointer outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-foreground", open === i && "invisible")}
            style={{ top: railTop - (4 / VB_H) * h, width: boxW, height: h, zIndex: active === i ? 30 : 10 + i }}
          >
            <ClothingPiece item={it} index={i} uid={uid} tag={formatPrice(it.price_paise)} register={register} />
          </button>
        ))}
      </div>
      {layout.carousel && count > 1 ? (
        <div className="mt-1 flex justify-center gap-1" role="group" aria-label="Pieces">
          {items.map((it, i) => (
            <button key={it.slug} type="button" tabIndex={-1} aria-label={it.name} aria-current={middle === i} onClick={() => { stop(); choose(i); }} className="flex size-11 items-center justify-center">
              <span className={cn("h-1.5 rounded-full transition-[width,background-color] duration-(--duration-base)", middle === i ? "w-6 bg-foreground" : "w-1.5 bg-foreground/25")} />
            </button>
          ))}
        </div>
      ) : null}
      <div id={`${uid}-caption`} aria-live="polite" className="container-page mt-4 flex min-h-12 flex-col items-center gap-1 text-center">
        {current ? (
          <>
            <p className="text-sm text-foreground">{current.name}</p>
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatPrice(current.price_paise)} · {active! + 1} of {count}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Brush along the rail, slide a piece, lift one off to see it closer.</p>
        )}
      </div>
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
        side={sheetSide}
        returnFocus={stage}
        onClose={() => {
          const i = open;
          setOpen(null);
          if (i !== null) swingAt(i, (i % 2 ? 1 : -1) * 44);
        }}
      />
    </section>
  );
}
