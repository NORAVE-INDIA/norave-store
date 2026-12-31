"use client";

import Link from "next/link";
import { type MouseEvent, type ReactNode, useEffect, useId, useState, useSyncExternalStore, ViewTransition } from "react";

/** The name the card's photo and the product page's first photo share, so the photo grows from one into the other. */
export function photoMorph(slug: string): string {
  return `photo-${slug}`;
}

// The card last tapped, by its place on the page: only that one carries the name, so a piece shown twice on a page
// (two rails) never gives two photos one name. Browser Back swaps the page at once, as a phone's swipe back moves it.
/** A card's tap: which card, its piece and its first photo's file, already in the browser. */
let lifted: { id: string; slug: string; src: string } | null = null;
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
 * For the product page: the file of the card's first photo it has just grown from, so it shows that until its own sharp
 * one is in, and fades in what the moving photo passed over; null when it did not come from a card for this piece. Once
 * the page is there the card lets go of the name, so no later page waits for nothing.
 */
export function useLanded(slug: string): string | null {
  const [flew] = useState(() => (lifted?.slug === slug ? lifted.src : null));
  useEffect(() => {
    if (lifted) lift(null);
  }, []);
  return flew;
}

/**
 * The card's link (Phase 19f4c): the photo inside it grows into the product page's photo when tapped. Always the first
 * photo: one shown on hover fades away at the tap (data-tapped), so the page never opens on a later photo (owner, 1 Jan 2027).
 */
export function CardLink({ slug, className, photo, tabIndex, children }: { slug: string; className: string; photo: ReactNode; tabIndex?: number; children: ReactNode }) {
  const id = useId();
  const mine = useSyncExternalStore(
    subscribe,
    () => lifted?.id === id,
    () => false,
  );
  // A new tab or window leaves this page where it is, so nothing grows here.
  const tap = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    lift({ id, slug, src: e.currentTarget.querySelector("img")?.currentSrc ?? "" });
  };
  // Back before the page came leaves the card tapped: pointed at again, it shows its second photo as before.
  const back = mine ? () => lift(null) : undefined;
  return (
    <Link href={`/products/${slug}`} className={className} tabIndex={tabIndex} onClick={tap} onPointerEnter={back} data-tapped={mine || undefined}>
      <ViewTransition name={mine ? photoMorph(slug) : undefined} share="morph" default="none">
        {photo}
      </ViewTransition>
      {children}
    </Link>
  );
}
