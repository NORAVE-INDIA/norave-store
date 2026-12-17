"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { ProductImage } from "@/components/shared/product-image";
import { Skeleton } from "@/components/ui/skeleton";
import type { CollectionCard } from "@/lib/api/collections";
import { cn } from "@/lib/utils";

import { isHere } from "./categories";

/**
 * The shop and the category pages, where the rings help; elsewhere (home, a piece, the bag, the account) they would only
 * push the page down (owner, 17 Dec 2026: not on the home page).
 */
export const onBrowsingPage = (path: string) => /^\/(shop|collections)(\/|$)/.test(path);

const RING = "grid size-16 place-items-center rounded-full p-[3px] transition-[background-color,transform] duration-200 ease-snap group-active:scale-[0.94]";
const INSIDE = "grid size-full place-items-center overflow-hidden rounded-full border-[3px] border-background bg-card";

/**
 * The categories as story rings (Phase 19c, design 5), on phones and computers alike (owner, 17 Dec 2026): All, then each
 * collection's cover from Mission Control.
 * The one the shopper is in is ringed in the highlight. Only on the browsing pages, and only when there are collections.
 */
export function CategoryRings({ collections }: { collections: Pick<CollectionCard, "slug" | "name" | "cover">[] }) {
  const path = usePathname() ?? "/";
  // On Deals (the dock's /shop?offers=1) no ring is the shopper's page, not even All.
  const offers = useSearchParams()?.has("offers") ?? false;
  if (collections.length === 0 || !onBrowsingPage(path)) return null;
  const items = [{ href: "/shop", name: "All", cover: null }, ...collections.map((c) => ({ href: `/collections/${c.slug}`, name: c.name, cover: c.cover }))];
  return (
    <nav aria-label="Collections">
      <ul className="container-page flex list-none gap-4 overflow-x-auto pt-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => {
          const here = !offers && isHere(path, item.href);
          return (
            <li key={item.href} className="flex-none">
              <Link
                href={item.href}
                aria-current={here ? "page" : undefined}
                className="group flex w-16 flex-col items-center gap-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden className={cn(RING, here ? "bg-highlight-fill" : "bg-border")}>
                  <span className={INSIDE}>
                    {item.cover ? (
                      <ProductImage image={{ ...item.cover, alt: "" }} sizes="64px" className="size-full object-cover" />
                    ) : (
                      <LayoutGrid strokeWidth={1.5} className="size-5 text-foreground" />
                    )}
                  </span>
                </span>
                <span className={cn("w-full truncate text-center text-xs", here ? "font-medium text-foreground" : "text-muted-foreground")}>{item.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The rings' place while the list loads, on the same pages, so the page under them never jumps down. */
export function CategoryRingsSkeleton() {
  const path = usePathname() ?? "/";
  if (!onBrowsingPage(path)) return null;
  return (
    <div aria-hidden className="container-page flex gap-4 overflow-hidden pt-4 pb-1">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex w-16 flex-none flex-col items-center gap-2">
          <Skeleton className="size-16 rounded-full" />
          <Skeleton className="h-2.5 w-10 rounded-full" />
        </div>
      ))}
    </div>
  );
}
