"use client";

import Link from "next/link";
import { type MouseEvent, type ReactNode, useEffect, useId, useState, useSyncExternalStore, ViewTransition } from "react";

/** The name the card's photo and the product page's first photo share, so the photo grows from one into the other. */
export function photoMorph(slug: string): string {
  return `photo-${slug}`;
}

// The card last tapped, by its place on the page: only that one carries the name, so a piece shown twice on a page
// (two rails) never gives two photos one name. Browser Back swaps the page at once, as a phone's swipe back moves it.
let lifted: { id: string; slug: string } | null = null;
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
 * For the product page: true when its photo has just grown from a card for this piece, so it fades in what the
 * moving photo passed over. Once the page is there the card lets go of the name, so no later page waits for nothing.
 */
export function useLanded(slug: string): boolean {
  const [flew] = useState(() => lifted?.slug === slug);
  useEffect(() => {
    if (lifted) lift(null);
  }, []);
  return flew;
}

/** The card's link (Phase 19f4c): the photo inside it grows into the product page's photo when tapped. */
export function CardLink({ slug, className, photo, children }: { slug: string; className: string; photo: ReactNode; children: ReactNode }) {
  const id = useId();
  const mine = useSyncExternalStore(
    subscribe,
    () => lifted?.id === id,
    () => false,
  );
  // A new tab or window leaves this page where it is, so nothing grows here.
  const tap = (e: MouseEvent) => {
    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) lift({ id, slug });
  };
  return (
    <Link href={`/products/${slug}`} className={className} onClick={tap}>
      <ViewTransition name={mine ? photoMorph(slug) : undefined} share="morph" default="none">
        {photo}
      </ViewTransition>
      {children}
    </Link>
  );
}
