"use client";

import { UserRound } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

/**
 * The picture's version on this browser: the photo is kept by the browser for ten minutes under its address, so a new
 * choice (onboarding O3) changes the address and every picture on the page shows it at once.
 */
const PICTURE_VERSION = "nv-pic";
const PICTURE_EVENT = "nv-pic";

function readVersion(): string {
  try {
    return localStorage.getItem(PICTURE_VERSION) ?? "";
  } catch {
    return "";
  }
}

function onVersion(change: () => void) {
  window.addEventListener(PICTURE_EVENT, change);
  window.addEventListener("storage", change);
  return () => {
    window.removeEventListener(PICTURE_EVENT, change);
    window.removeEventListener("storage", change);
  };
}

/** Tells every picture on the page, and in other tabs, that the shopper chose a new one. */
export function pictureChanged() {
  try {
    localStorage.setItem(PICTURE_VERSION, String(Date.now()));
  } catch {
    // Private windows may refuse; the new picture shows on the next sign in.
  }
  window.dispatchEvent(new Event(PICTURE_EVENT));
}

/** The picture's version, which changes the moment the shopper chooses a new picture here or in another tab. */
export function usePictureVersion(): string {
  return useSyncExternalStore(onVersion, readVersion, () => "");
}

/** The first letter of a name, for the circle shown when there is no photo. */
export function initialOf(name: string): string {
  const first = name.trim().match(/\p{L}|\p{N}/u)?.[0];
  return first ? first.toLocaleUpperCase() : "";
}

/**
 * The shopper's Google photo, served from the store's own address (the browser never asks Google). With no photo it
 * falls back to the first letter of the name, or to the plain person mark where the name is not known (the header,
 * which is the same for every shopper).
 */
export function Avatar({
  mark,
  src,
  name = "",
  hasPhoto = true,
  onMissing,
  className,
}: {
  /** This sign in's mark: the photo's address changes with each sign in, so no cache shows someone else's. */
  mark: string;
  /** Another photo than the shopper's own: a review writer's, from the store's own address. */
  src?: string;
  name?: string;
  hasPhoto?: boolean;
  /** Told when the photo turned out not to exist, so the header can stop asking for it this visit. */
  onMissing?: () => void;
  className?: string;
}) {
  const version = usePictureVersion();
  // A failure is remembered against the address, so a new picture is tried again.
  const own = `/api/account/photo?s=${encodeURIComponent(mark)}${version ? `&v=${version}` : ""}`;
  const [failed, setFailed] = useState("");
  const shown = src ?? own;
  const letter = initialOf(name);
  if (hasPhoto && failed !== shown) {
    return (
      // A plain img: the photo is private to this browser and already small, so the image server would add nothing.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={shown}
        alt=""
        aria-hidden
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          setFailed(shown);
          onMissing?.();
        }}
        className={cn("rounded-full bg-muted object-cover", className)}
      />
    );
  }
  if (letter) {
    return (
      <span aria-hidden className={cn("inline-flex items-center justify-center rounded-full bg-foreground font-display text-background", className)}>
        {letter}
      </span>
    );
  }
  return <UserRound aria-hidden className={cn("text-foreground", className)} strokeWidth={1.5} />;
}
