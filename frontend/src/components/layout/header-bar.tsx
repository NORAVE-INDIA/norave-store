"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

import { useBag } from "@/features/bag/bag-provider";
import { useHeaderSteps } from "@/features/checkout/header-steps";
import { followScroll, headerGone, setHeaderAway } from "@/lib/header-away";
import { cn } from "@/lib/utils";

/** How long the page rests before a header left half way goes to the nearer side, in milliseconds. */
const REST = 180;

/** How far down the page is, without the bounce past its ends on an iPhone, which would read as a change of mind. */
const place = () => Math.min(Math.max(window.scrollY, 0), Math.max(document.documentElement.scrollHeight - window.innerHeight, 0));

/** A menu of the header is open, or a keyboard stands on one of its buttons. */
const inUse = (bar: HTMLElement) => bar.querySelector('[aria-expanded="true"], :focus-visible') !== null;

/**
 * The bar both headers stand in (owner, 28 Dec 2026): it moves up out of the way as the shopper moves down the page and
 * comes back as they move up, always at the speed of their own scroll (owner, 29 Dec 2026), so the pieces get the whole
 * screen and the menu, search and bag are one small scroll away. It stays at the top of a page, while it is in use, and on checkout, whose steps are always in sight.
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
    let last = place();
    // A leap as the first move is the page itself, put where Back or a link to one part of it opens.
    let opening = true;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const settle = () => setHeaderAway(headerGone() > 0.5 && place() >= el.offsetHeight && !inUse(el));
    const onScroll = () => {
      const now = place();
      const moved = now - last;
      const first = opening;
      last = now;
      opening = false;
      if (moved === 0 || (moved > 0 && inUse(el))) return;
      clearTimeout(rest);
      const tall = el.offsetHeight;
      // A leap (a jump down the page, a hard flick) is too much for one frame, so the header takes its own moment.
      if (Math.abs(moved) >= tall) return first ? undefined : setHeaderAway(moved > 0);
      // From where it is seen now, as it may be on its way; never further gone than the page has moved.
      const gone = Math.max(Math.min(moved - el.getBoundingClientRect().top, tall, now), 0) / tall;
      followScroll(gone);
      if (gone > 0 && gone < 1) rest = setTimeout(settle, REST);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(rest);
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
        // On paper it is always there.
        "transition-[translate] duration-(--header-pace) ease-snap motion-reduce:transition-none not-print:-translate-y-[calc(var(--header-gone)*100%)]",
        className,
      )}
    >
      {children}
    </header>
  );
}
