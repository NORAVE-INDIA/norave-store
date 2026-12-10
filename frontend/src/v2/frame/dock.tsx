"use client";

import { House, type LucideIcon, Search, ShoppingBag, Tag } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState } from "react";

import { useBag } from "@/features/bag/bag-provider";
import type { FrameWords } from "@/lib/frame-words";
import { cn } from "@/lib/utils";

import { duration, ease, spring } from "../motion";
import { useDockDrag } from "./use-dock-drag";

/** Where Offers leads: the shop with only pieces below their MRP. */
export const OFFERS_HREF = "/shop?offers=1";
/** How long a tapped page may take to open before the pill goes back to the page still on screen. */
const GOING_MS = 8000;

const ITEM =
  "relative grid h-12 w-14 place-items-center rounded-full text-foreground outline-none transition-[transform,color] duration-[120ms,300ms] ease-snap active:scale-[0.97] group-data-[dragging=true]:active:scale-100 focus-visible:ring-2 focus-visible:ring-ring";

const FIELD = "input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable]";

/** True while the shopper types in a field, so the dock steps aside for the keyboard. */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const field = (t: EventTarget | null) => t instanceof HTMLElement && t.matches(FIELD);
    const on = (e: FocusEvent) => field(e.target) && setTyping(true);
    const off = (e: FocusEvent) => field(e.target) && setTyping(false);
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => {
      document.removeEventListener("focusin", on);
      document.removeEventListener("focusout", off);
    };
  }, []);
  return typing;
}

type Item = "home" | "search" | "offers" | "bag";

/**
 * The one dock item lit for a page (owner, 10 Dec 2026: Home went dark on a product page). Offers on the shop's offers,
 * Search on the results, the bag on its page, Home everywhere else. `offers` is null while the address's picks are
 * not read yet, and then nothing is lit on the shop rather than the wrong item for a moment.
 */
export function litItem(path: string, offers: boolean | null): Item | null {
  if (path === "/shop") return offers === null ? null : offers ? "offers" : "home";
  if (path === "/search") return "search";
  if (path === "/bag") return "bag";
  return "home";
}

// The icon over the lit pill; its colour comes in as slowly as the pill slides under it.
const LIT = "text-background";

/** The lit item's dark pill: one for the whole dock, so it slides to the item lit next (owner, 10 Dec 2026). */
function LitPill() {
  const reduce = useReducedMotion();
  return (
    <motion.span
      aria-hidden
      layoutId="dock-lit"
      transition={reduce ? { duration: 0 } : spring.dock}
      className="absolute inset-0 -z-10 rounded-full bg-foreground"
    />
  );
}

/**
 * The floating dock on phones (owner, 8 Dec 2026): Home, Search, Offers and the bag, always in reach of the thumb.
 * It steps down out of the way while the shopper types, and is gone on checkout, which has its own way forward.
 * Every item opens its own page, so the dock stays put and its pill glides to the item tapped. A drag along it moves a
 * lens under the finger and opens what the finger is lifted on. Its spoken names are Mission Control's frame words.
 */
export function Dock({ words }: { words: FrameWords }) {
  const path = usePathname() ?? "/";
  const typing = useTyping();
  const reduce = useReducedMotion();
  const { data } = useBag();
  const count = data?.count ?? 0;
  const drag = useDockDrag();
  // The page a dock link is opening: the pill moves there at the tap, not when the page has loaded.
  const [going, setGoing] = useState<Item | null>(null);
  // A page that never opens (lost connection, the shopper went Back) gives the pill back to the page still open.
  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => setGoing(null), GOING_MS);
    return () => clearTimeout(t);
  }, [going]);
  if (path.startsWith("/checkout")) return null;
  const route = litItem(path, null);
  const lit = (item: Item) => (going ? going === item : route === item);
  const link = { going, onGo: setGoing };
  return (
    <>
      {/* Room under the footer on a phone, so the dock never covers its last line. */}
      <div aria-hidden className="h-24 md:hidden" />
      <motion.nav
        aria-label="Store"
        initial={false}
        animate={typing ? { y: reduce ? 0 : 96, opacity: 0 } : { y: 0, opacity: 1 }}
        transition={{ duration: typing ? duration.sheetOut : duration.toast, ease: ease.out }}
        {...drag.handlers}
        // While dragging, the item pressed first no longer shrinks: the lens is what answers the finger.
        data-dragging={drag.dragging}
        className={cn(
          "group",
          // Sideways belongs to the dock's drag; up and down still scroll the page.
          "fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-40 mx-auto flex w-max touch-pan-y gap-1 rounded-full border border-border p-1.5 shadow-lift select-none [-webkit-touch-callout:none] md:hidden",
          "bg-card/75 backdrop-blur-xl backdrop-saturate-150",
          typing && "pointer-events-none",
        )}
      >
        {/* Home and Offers wait on the address's picks (the shop's offers), each in its own Suspense, so nothing else remounts. */}
        <Suspense fallback={<DockLink item="home" href="/" label={words.dock_home} on={route === "home"} lit={lit("home")} onGo={setGoing} Icon={House} />}>
          <ReadDockLink item="home" href="/" label={words.dock_home} path={path} Icon={House} {...link} />
        </Suspense>
        {/* Search and the bag open their own pages (owner, 10 Dec 2026): a sheet over the page took the dock away with it. */}
        <DockLink item="search" href="/search" label={words.search_label} on={route === "search"} lit={lit("search")} onGo={setGoing} Icon={Search} />
        <Suspense fallback={<DockLink item="offers" href={OFFERS_HREF} label={words.dock_offers} on={route === "offers"} lit={lit("offers")} onGo={setGoing} Icon={Tag} />}>
          <ReadDockLink item="offers" href={OFFERS_HREF} label={words.dock_offers} path={path} Icon={Tag} {...link} />
        </Suspense>
        <DockLink item="bag" href="/bag" label={`${words.dock_bag}, ${count} ${count === 1 ? "piece" : "pieces"}`} on={route === "bag"} lit={lit("bag")} onGo={setGoing} Icon={ShoppingBag}>
          {count > 0 ? (
            <span aria-hidden className="absolute top-1.5 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-highlight-fill px-1 text-[0.6rem] leading-4 text-on-highlight tabular-nums">
              {count}
            </span>
          ) : null}
        </DockLink>
        {/* The lens over the item under a dragging finger; it never takes a tap. */}
        <motion.span
          aria-hidden
          initial={false}
          animate={{ opacity: drag.dragging ? 1 : 0, scale: drag.dragging ? 1.1 : reduce ? 1.1 : 0.9 }}
          transition={{ duration: duration.press, ease: ease.out }}
          style={{ x: drag.x }}
          className="pointer-events-none absolute top-1.5 left-0 h-12 w-14 rounded-full border border-border bg-foreground/10"
        />
      </motion.nav>
    </>
  );
}

type LinkProps = { item: Item; href: string; label: string; Icon: LucideIcon; onGo: (item: Item | null) => void; children?: ReactNode };

function ReadDockLink({ path, going, ...link }: LinkProps & { path: string; going: Item | null }) {
  const offers = useSearchParams()?.get("offers") === "1";
  const here = litItem(path, offers);
  const { onGo } = link;
  // A new page (or the offers switched on or off) is where the shopper now is, so the tap's guess gives way.
  useEffect(() => onGo(null), [path, offers, onGo]);
  return <DockLink {...link} on={here === link.item} lit={going ? going === link.item : here === link.item} />;
}

/** `on` is the page open now, for screen readers; `lit` is where the pill sits, which a tap moves at once. */
function DockLink({ item, href, label, on, lit, onGo, Icon, children }: LinkProps & { on: boolean; lit: boolean }) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={on ? "page" : undefined}
      onClick={(e) => {
        // Only a plain tap that opens the page here moves the light; a new tab or a held key leaves this page as it is.
        if (!e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) onGo(item);
      }}
      className={cn(ITEM, lit && LIT)}
    >
      {lit ? <LitPill /> : null}
      <Icon aria-hidden strokeWidth={1.5} className="size-5" />
      {children}
    </Link>
  );
}
