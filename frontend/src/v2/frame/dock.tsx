"use client";

import { House, type LucideIcon, Search, ShoppingBag, Tag } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState } from "react";

import { BagCount } from "@/features/bag/bag-count";
import { useBag } from "@/features/bag/bag-provider";
import type { FrameWords } from "@/lib/frame-words";
import { isPlainTap } from "@/lib/plain-tap";
import { HERS, type Side } from "@/lib/side/side";
import { useAskSide, useSide } from "@/lib/side/side-store";
import { useTyping } from "@/lib/use-typing";
import { cn } from "@/lib/utils";

import { duration, ease } from "../motion";
import { useDockDrag } from "./use-dock-drag";

/** Where Offers leads: the shop with only pieces below their MRP. */
export const OFFERS_HREF = "/shop?offers=1";
/** The same two on the women's side. */
const PLACES: Record<Side, { home: string; offers: string }> = { men: { home: "/", offers: OFFERS_HREF }, women: { home: HERS.home, offers: `${HERS.shop}?offers=1` } };
/** How long a tapped page may take to open before the light goes back to the page still on screen. */
const GOING_MS = 8000;

type Item = "home" | "search" | "offers" | "bag";
/** The items as they stand in the dock, for the one under a sliding finger. */
const ORDER: Item[] = ["home", "search", "offers", "bag"];

// The lit item opens into a wide pill, the others give it the room.
const ITEM =
  "group/item relative grid h-12 w-14 place-items-center rounded-full text-foreground outline-none transition-[width,scale] duration-[300ms,120ms] ease-snap active:scale-[0.97] group-data-[dragging=true]:active:scale-100 data-lit:w-28 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";
// Fades in as the item opens and is gone quicker than it came.
const FADE = "opacity-0 transition-[opacity,scale] duration-150 ease-snap group-data-lit/item:opacity-100 group-data-lit/item:duration-300 motion-reduce:transition-opacity";

/**
 * The one dock item lit for a page, only on the page it opens (owner, 27 Dec 2026: Home stayed lit on the shop, a
 * product and most other pages). A page the dock does not open lights nothing; the header names it. `offers` is null
 * while the address's picks are not read yet.
 */
export function litItem(path: string, offers: boolean | null): Item | null {
  if (path === "/" || path === HERS.home) return "home";
  if ((path === "/shop" || path === HERS.shop) && offers) return "offers";
  if (path === "/search") return "search";
  if (path === "/bag") return "bag";
  return null;
}

/**
 * The floating dock on phones (owner, 8 Dec 2026): Home, Search, Offers and the bag, always in reach of the thumb.
 * It steps down out of the way while the shopper types, and is gone on checkout, which has its own way forward.
 * Every item opens its own page, so the dock stays put. The item lit opens into a pill of its own colour with its name
 * in place of the icon (owner, 29 Dec 2026, after 21st.dev's Gradient Menu): at a tap, on a new page, and one after the
 * other under a finger sliding along the dock, which opens what it is lifted on. The names are Mission Control's frame words.
 */
export function Dock({ words }: { words: FrameWords }) {
  const path = usePathname() ?? "/";
  const typing = useTyping();
  const reduce = useReducedMotion();
  const { data } = useBag();
  const count = data?.count ?? 0;
  const drag = useDockDrag();
  const side = useSide();
  const places = PLACES[side];
  const search = useAskSide() === null ? "/search" : `/search?for=${side}`;
  // The page a dock link is opening: the light moves there at the tap, not when the page has loaded.
  const [going, setGoing] = useState<Item | null>(null);
  // A page that never opens (lost connection, the shopper went Back) gives the light back to the page still open.
  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => setGoing(null), GOING_MS);
    return () => clearTimeout(t);
  }, [going]);
  if (path.startsWith("/checkout")) return null;
  const route = litItem(path, null);
  // The item under the finger comes first, then the page being opened, then the page open now.
  const held = drag.over === null ? going : ORDER[drag.over];
  const lit = (item: Item) => (held ?? route) === item;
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
        // While dragging, the item pressed first no longer shrinks: the item opening under the finger is the answer.
        data-dragging={drag.dragging}
        className={cn(
          "group",
          // Sideways belongs to the dock's drag; up and down still scroll the page.
          "fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-40 mx-auto flex w-max touch-pan-y gap-1 rounded-full border border-border p-1.5 shadow-lift select-none [-webkit-touch-callout:none] md:hidden",
          "bg-card/75 backdrop-blur-xl backdrop-saturate-150",
          typing && "pointer-events-none",
        )}
      >
        <DockLink item="home" href={places.home} name={words.dock_home} on={route === "home"} lit={lit("home")} onGo={setGoing} Icon={House} />
        {/* Search and the bag open their own pages (owner, 10 Dec 2026): a sheet over the page took the dock away with it. */}
        <DockLink item="search" href={search} name={words.search_label} on={route === "search"} lit={lit("search")} onGo={setGoing} Icon={Search} />
        {/* Offers waits on the address's picks (the shop's offers), in its own Suspense, so nothing else remounts. */}
        <Suspense fallback={<DockLink item="offers" href={places.offers} name={words.dock_offers} on={route === "offers"} lit={lit("offers")} onGo={setGoing} Icon={Tag} />}>
          <ReadDockLink item="offers" href={places.offers} name={words.dock_offers} path={path} Icon={Tag} held={held} onGo={setGoing} />
        </Suspense>
        <DockLink item="bag" href="/bag" name={words.dock_bag} label={`${words.dock_bag}, ${count} ${count === 1 ? "piece" : "pieces"}`} on={route === "bag"} lit={lit("bag")} onGo={setGoing} Icon={ShoppingBag}>
          <BagCount count={count} className="absolute top-1.5 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-highlight-fill px-1 text-[0.6rem] leading-4 text-on-highlight tabular-nums" />
        </DockLink>
      </motion.nav>
    </>
  );
}

type LinkProps = { item: Item; href: string; /** Shown on the open item. */ name: string; /** Spoken, when it says more than the name. */ label?: string; Icon: LucideIcon; onGo: (item: Item | null) => void; children?: ReactNode };

function ReadDockLink({ path, held, ...link }: LinkProps & { path: string; held: Item | null }) {
  const offers = useSearchParams()?.get("offers") === "1";
  const here = litItem(path, offers);
  const { onGo } = link;
  // A new page (or the offers switched on or off) is where the shopper now is, so the tap's guess gives way.
  useEffect(() => onGo(null), [path, offers, onGo]);
  return <DockLink {...link} on={here === link.item} lit={(held ?? here) === link.item} />;
}

/** `on` is the page open now, for screen readers; `lit` is the one opened, which a tap or a sliding finger moves at once. */
function DockLink({ item, href, name, label = name, on, lit, onGo, Icon, children }: LinkProps & { on: boolean; lit: boolean }) {
  // Its own colour, from tokens.css and women.css.
  const tone = { backgroundImage: `var(--dock-${item})` };
  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={on ? "page" : undefined}
      // Where the season's light from Add to bag lands.
      data-bag-target={item === "bag" || undefined}
      onClick={(e) => {
        // Only a plain tap that opens the page here moves the light; a new tab or a held key leaves this page as it is.
        if (isPlainTap(e)) onGo(item);
      }}
      data-lit={lit || undefined}
      className={ITEM}
    >
      {/* The soft glow under the dock, then the colour itself. */}
      <span aria-hidden style={tone} className={cn(FADE, "absolute inset-x-1 top-2.5 -z-10 h-full rounded-full blur-[14px] group-data-lit/item:opacity-55")} />
      <span aria-hidden style={tone} className={cn(FADE, "absolute inset-0 rounded-full season-edge")} />
      <Icon aria-hidden strokeWidth={1.5} className="size-5 transition-[opacity,scale] duration-200 ease-snap group-data-lit/item:scale-50 group-data-lit/item:opacity-0 motion-reduce:transition-opacity" />
      {/* The bag's name keeps clear of its number. */}
      <span aria-hidden className={cn("absolute inset-x-0 grid text-center", item === "bag" ? "px-6.5" : "px-3")}>
        <span className={cn(FADE, "scale-75 truncate text-xs font-medium tracking-wide text-(--on-dock) uppercase group-data-lit/item:scale-100 group-data-lit/item:delay-75")}>{name}</span>
      </span>
      {children}
    </Link>
  );
}
