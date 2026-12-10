"use client";

import { UserRound } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";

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
  const [failed, setFailed] = useState(false);
  const letter = initialOf(name);
  if (hasPhoto && !failed) {
    return (
      // A plain img: the photo is private to this browser and already small, so the image server would add nothing.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src ?? `/api/account/photo?s=${encodeURIComponent(mark)}`}
        alt=""
        aria-hidden
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          setFailed(true);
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
