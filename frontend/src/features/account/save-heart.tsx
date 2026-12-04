"use client";

import { Heart } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";

import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { useSaved } from "./use-saved";

type Props = {
  slug: string;
  name: string;
  /** page: beside the price, fills once with Motion. card: over a card's photo, CSS only (lists of many cards). */
  variant: "page" | "card";
  className?: string;
};

const BOX = "inline-flex size-11 shrink-0 items-center justify-center outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const CARD = "bg-background/90 text-foreground transition-colors duration-(--duration-base) hover:bg-background motion-reduce:transition-none";

/**
 * The heart (Phase 4, step 4c): saves the piece for a signed in shopper, and turns back if the save fails. Signed out
 * it goes to sign in and comes back saving the piece. A button beside a card's link, never inside it.
 */
export function SaveHeart({ slug, name, variant, className }: Props) {
  const saved = useSaved();
  const on = saved.signedIn && saved.isSaved(slug);
  const look = cn(BOX, variant === "card" && CARD, className);
  if (!saved.signedIn) {
    return (
      <Link
        href={saved.signInToSave(slug)}
        prefetch={false}
        onClick={(e) => {
          // The page's own filters and sort come back after sign in too. The router would go to its own href, not the
          // link's, so a plain click goes there itself (sign in leaves the page anyway); a new tab takes the link.
          const to = saved.signInToSave(slug, window.location.search);
          e.currentTarget.href = to;
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          window.location.assign(to);
        }}
        aria-label={`Sign in to save ${name}`}
        className={cn(look, "text-foreground")}
      >
        <Heart aria-hidden className="size-5" strokeWidth={1.5} />
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-busy={!saved.ready}
      aria-label={on ? `Saved. Let ${name} go` : `Save ${name}`}
      onClick={(e) => {
        e.preventDefault();
        saved.toggle(slug);
      }}
      className={look}
    >
      {variant === "page" ? <PageHeart on={on} /> : <Heart aria-hidden className={cn("size-5 transition-[fill] duration-(--duration-base) motion-reduce:transition-none", on && "fill-current")} strokeWidth={1.5} />}
    </button>
  );
}

/** On the product page the heart fills once when saved: a small settle, never a bounce. */
function PageHeart({ on }: { on: boolean }) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      key={on ? "on" : "off"}
      initial={reduce || !on ? false : { scale: 0.82 }}
      animate={{ scale: 1 }}
      transition={{ duration: duration.base, ease }}
      className="inline-flex"
    >
      <Heart aria-hidden className={cn("size-5", on && "fill-current")} strokeWidth={1.5} />
    </motion.span>
  );
}

/** Why the last save was refused (the 200 limit, a piece gone), in the shopper's words; nothing otherwise. */
export function SaveError() {
  const { error } = useSaved();
  return error ? (
    <p role="alert" className="-mt-6 text-sm text-foreground">
      {error}
    </p>
  ) : null;
}
