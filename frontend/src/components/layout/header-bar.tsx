"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

import { useBag } from "@/features/bag/bag-provider";
import { useHeaderSteps } from "@/features/checkout/header-steps";
import { headerAway, setHeaderAway } from "@/lib/header-away";
import { cn } from "@/lib/utils";

/** How far the page must move one way before the header answers, in pixels, so a resting thumb never makes it flicker. */
const TURN = 12;

/** How far down the page is, without the bounce past its ends on an iPhone, which would read as a change of mind. */
const place = () => Math.min(Math.max(window.scrollY, 0), Math.max(document.documentElement.scrollHeight - window.innerHeight, 0));

/** A menu of the header is open, or a keyboard stands on one of its buttons. */
const inUse = (bar: HTMLElement) => bar.querySelector('[aria-expanded="true"], :focus-visible') !== null;

/**
 * The bar both headers stand in (owner, 28 Dec 2026): it steps up out of the way as the shopper moves down the page and
 * is back the moment they move up, so the pieces get the whole screen and the menu, search and bag are one small scroll
 * away. It stays at the top of a page, while it is in use, and on checkout, whose steps are always in sight.
 */
export function HeaderBar({ className, children }: { className?: string; children: ReactNode }) {
  const bar = useRef<HTMLElement>(null);
  const path = usePathname() ?? "/";
  const held = useHeaderSteps(path) !== null;
  const count = useBag().data?.count ?? 0;

  // Its height, for whatever is held under it (under-header in globals.css).
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(() => document.documentElement.style.setProperty("--header", `${el.offsetHeight}px`));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // Every page opens with it.
  useEffect(() => {
    setHeaderAway(false);
    const el = bar.current;
    if (!el || held) return;
    // Where the shopper last turned round. The first move may be the page itself, put where Back or a link to one part of
    // it opens, so it only says where the shopper starts.
    let turn: number | null = null;
    const onScroll = () => {
      const now = place();
      const away = headerAway();
      turn = turn === null ? now : away ? Math.max(turn, now) : Math.min(turn, now);
      const next = now > el.offsetHeight && (away ? turn - now < TURN : now - turn > TURN && !inUse(el));
      if (next === away) return;
      setHeaderAway(next);
      turn = now;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      setHeaderAway(false);
    };
  }, [path, held]);

  // A piece just put in the bag: a header that holds the bag (a computer's) comes back with the new number.
  const had = useRef(count);
  useEffect(() => {
    const bags = [...(bar.current?.querySelectorAll("[data-bag-target]") ?? [])];
    if (count > had.current && bags.some((el) => el.getClientRects().length > 0)) setHeaderAway(false);
    had.current = count;
  }, [count]);

  return (
    <header
      ref={bar}
      // Tab into it while it is away brings it back.
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) setHeaderAway(false);
      }}
      className={cn(
        "sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/80",
        // Leaving is quicker than arriving. Less movement asked for: it fades where it stands. On paper it is always there.
        "transition-[translate,opacity] duration-300 ease-snap header-away:duration-200 header-away:ease-move",
        "motion-safe:not-print:header-away:-translate-y-full motion-reduce:not-print:header-away:opacity-0 motion-reduce:header-away:pointer-events-none",
        className,
      )}
    >
      {children}
    </header>
  );
}
