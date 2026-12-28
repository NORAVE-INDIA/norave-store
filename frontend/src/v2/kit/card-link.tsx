"use client";

import Link from "next/link";
import { type MouseEvent, type ReactNode, useEffect, useId, useState, useSyncExternalStore, ViewTransition } from "react";

/** The name the card's photo and the product page's first photo share, so the photo grows from one into the other. */
export function photoMorph(slug: string): string {
  return `photo-${slug}`;
}

// The card last tapped, by its place on the page: only that one carries the name, so a piece shown twice on a page
// (two rails) never gives two photos one name. Browser Back swaps the page at once, as a phone's swipe back moves it.
/** A card's tap: which card, its piece, the photo it showed (0 or 1) and that photo's file, already in the browser. */
export type Lift = { id: string; slug: string; photo: number; src: string };
let lifted: Lift | null = null;
const listeners = new Set<() => void>();
const subscribe = (on: () => void) => {
  listeners.add(on);
  return () => listeners.delete(on);
};
function lift(next: typeof lifted) {
  lifted = next;
  listeners.forEach((on) => on());
}

/**
 * For the product page: the photo it has just grown from on a card for this piece (0 the first, 1 the second the card
 * showed on hover) and its file, so it opens on that same photo, shows the card's file until its own sharp one is in,
 * and fades in what the moving photo passed over; null when it did not come from a card. Once the page is there the
 * card lets go of the name, so no later page waits for nothing.
 */
export function useLanded(slug: string): Pick<Lift, "photo" | "src"> | null {
  const [flew] = useState(() => (lifted?.slug === slug ? { photo: lifted.photo, src: lifted.src } : null));
  useEffect(() => {
    if (lifted) lift(null);
  }, []);
  return flew;
}

/** The card's link (Phase 19f4c): the photo inside it grows into the product page's photo when tapped. */
export function CardLink({ slug, className, photo, tabIndex, children }: { slug: string; className: string; photo: ReactNode; tabIndex?: number; children: ReactNode }) {
  const id = useId();
  const mine = useSyncExternalStore(
    subscribe,
    () => lifted?.id === id,
    () => false,
  );
  // A new tab or window leaves this page where it is, so nothing grows here. The photo on show grows: the second one
  // while the pointer or the keyboard is on the card, so the page never swaps it for the first as it lands (owner, 17 Dec 2026).
  const tap = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const photos = [...e.currentTarget.querySelectorAll("img")];
    const second = photos.find((img) => img.dataset.second !== undefined && Number(getComputedStyle(img).opacity) > 0.5);
    const shown = second ?? photos.find((img) => img.dataset.second === undefined);
    lift({ id, slug, photo: second ? 1 : 0, src: shown?.currentSrc ?? "" });
  };
  return (
    <Link href={`/products/${slug}`} className={className} tabIndex={tabIndex} onClick={tap}>
      <ViewTransition name={mine ? photoMorph(slug) : undefined} share="morph" default="none">
        {photo}
      </ViewTransition>
      {children}
    </Link>
  );
}
