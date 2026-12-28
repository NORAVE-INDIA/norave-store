"use client";

import { LayoutGrid } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { Skeleton } from "@/components/ui/skeleton";
import type { CollectionCard } from "@/lib/api/collections";
import { HERS, type Side, sideOfAddress, withSide } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { duration, spring } from "../motion";
import { isHere } from "./categories";

/**
 * The shop and the category pages, where the rings help; elsewhere (home, a piece, the bag, the account) they would only
 * push the page down (owner, 17 Dec 2026: not on the home page).
 */
export const onBrowsingPage = (path: string) => /^\/(shop|collections|women\/shop)(\/|$)/.test(path);

const RING = "relative grid size-16 place-items-center rounded-full bg-border p-[3px] transition-transform duration-200 ease-snap group-active:scale-[0.94]";
const INSIDE = "relative grid size-full place-items-center overflow-hidden rounded-full border-[3px] border-background bg-card";
// A page that never opens (lost connection, the shopper went Back) gives the light back to the page still open.
const GOING_MS = 8000;

type Ring = Pick<CollectionCard, "slug" | "name" | "cover">;

/**
 * The categories as story rings (Phase 19c, design 5), on phones and computers alike (owner, 17 Dec 2026): All, then each
 * collection's cover from Mission Control.
 * The one the shopper is in is ringed in the highlight. A tap glides the ring to the one tapped at once, and a light runs
 * round it until its page opens, so a slow page never looks like a missed tap (owner, 17 Dec 2026). Only on the browsing
 * pages, and only when there are collections. `sides` holds each open side's own list (its covers, and only what it
 * has); the address says whose is shown, and every ring keeps to it.
 */
export function CategoryRings({ collections: all, sides }: { collections: Ring[]; sides?: Partial<Record<Side, Ring[]>> }) {
  const path = usePathname() ?? "/";
  const params = useSearchParams();
  // On Deals (the dock's /shop?offers=1) no ring is the shopper's page, not even All.
  const offers = params?.has("offers") ?? false;
  const asked = sideOfAddress(path, params?.get("for") ?? null);
  const side = asked && sides?.[asked] ? asked : null;
  const collections = (side && sides?.[side]) || all;
  const reduce = useReducedMotion();
  // The page a ring is opening: the light moves there at the tap, not when the page has loaded.
  const [going, setGoing] = useState<string | null>(null);
  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => setGoing(null), GOING_MS);
    return () => clearTimeout(t);
  }, [going]);
  // A page put away to come back to (Back, or tapping its ring again) forgets the tap that left it.
  useEffect(() => () => setGoing(null), []);
  if (collections.length === 0 || !onBrowsingPage(path)) return null;
  const items = [{ href: side === "women" ? HERS.shop : "/shop", name: "All", cover: null }, ...collections.map((c) => ({ href: withSide(`/collections/${c.slug}`, side), name: c.name, cover: c.cover }))];
  return (
    <nav aria-label="Collections">
      <ul className="-mx-(--gutter) flex list-none gap-4 overflow-x-auto px-(--gutter) py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => {
          const here = !offers && isHere(path, item.href);
          const lit = going ? going === item.href : here;
          return (
            <li key={item.href} className="flex-none">
              <Link
                href={item.href}
                aria-current={here ? "page" : undefined}
                data-lit={lit || undefined}
                onClick={(e) => {
                  // Only a plain tap that opens the page here moves the light; a new tab or a held key leaves it.
                  if (!e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) setGoing(item.href);
                }}
                className="group flex w-16 flex-col items-center gap-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden className={RING}>
                  {lit ? <RingLight still={reduce ?? false} /> : null}
                  <span className={INSIDE}>
                    {item.cover ? (
                      <ProductImage image={{ ...item.cover, alt: "" }} sizes="64px" className="size-full object-cover" />
                    ) : (
                      <LayoutGrid strokeWidth={1.5} className="size-5 text-foreground" />
                    )}
                  </span>
                </span>
                <span
                  className={cn(
                    "w-full truncate text-center text-xs transition-colors duration-200",
                    lit ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {item.name}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * The lit ring. It glides to the ring tapped, and while that page is on its way it dims and a light runs round it,
 * brightest at its head, until the page opens (useLinkStatus). Less motion: it moves at once and stays still.
 */
function RingLight({ still }: { still: boolean }) {
  const { pending } = useLinkStatus();
  const waiting = pending && !still;
  return (
    <>
      <motion.span
        layoutId="ring-lit"
        // Dims only once the glide has landed, so the glide is seen.
        animate={{ opacity: waiting ? 0.3 : 1, transition: { duration: duration.tabs, delay: waiting ? 0.25 : 0 } }}
        transition={still ? { duration: 0 } : spring.dock}
        className="absolute inset-0 rounded-full bg-highlight-fill"
      />
      <AnimatePresence>
        {waiting ? (
          <motion.span
            key="wait"
            initial={{ opacity: 0, rotate: 0 }}
            animate={{ opacity: 1, rotate: 360, transition: { opacity: { duration: duration.tabs, delay: 0.25 }, rotate: { duration: 0.9, ease: "linear", repeat: Infinity } } }}
            exit={{ opacity: 0, transition: { duration: duration.press } }}
            className="absolute inset-0 rounded-full bg-[conic-gradient(transparent_0deg,transparent_60deg,var(--color-highlight-fill)_360deg)]"
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}

/** The rings' place while the list loads, on the same pages, so the page under them never jumps down. */
export function CategoryRingsSkeleton() {
  const path = usePathname() ?? "/";
  if (!onBrowsingPage(path)) return null;
  return (
    <div aria-hidden className="flex gap-4 overflow-hidden py-1">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex w-16 flex-none flex-col items-center gap-2">
          <Skeleton className="size-16 rounded-full" />
          <Skeleton className="h-2.5 w-10 rounded-full" />
        </div>
      ))}
    </div>
  );
}
