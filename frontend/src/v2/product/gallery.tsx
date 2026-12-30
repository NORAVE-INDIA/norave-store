"use client";

import { Check, Share } from "lucide-react";
import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { SaveHeart } from "@/features/account/save-heart";
import { ProductGallery } from "@/features/products/product-gallery";
import type { ProductImage } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { photoMorph, useLanded } from "../kit/card-link";
import { duration, ease } from "../motion";
import { PhotoGlow } from "../season/photo-glow";

const ROUND = "rounded-full bg-card/80 backdrop-blur-md";

/** Share the piece: the phone's own share sheet where there is one, otherwise the link copied, said with a tick. */
function ShareButton({ name }: { name: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      // Closing the share sheet without sharing is not a failure.
      await navigator.share({ title: name, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      aria-label={copied ? "Link copied" : `Share ${name}`}
      onClick={() => void share()}
      className={cn(ROUND, "inline-flex size-11 items-center justify-center text-foreground outline-none transition-transform duration-120 ease-snap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.94] motion-reduce:transition-none")}
    >
      {copied ? <Check aria-hidden strokeWidth={1.5} className="size-5" /> : <Share aria-hidden strokeWidth={1.5} className="size-5" />}
    </button>
  );
}

/** The photos in the new store (Phase 19f1): rounded, full width swipes with small photos under them, and the heart and Share on the photo. */
export function V2Gallery({ images, name, slug, start = 0 }: { images: ProductImage[]; name: string; slug: string; start?: number }) {
  // Come from a card, the photo flies over the heart and Share: they fade in as it lands, never pop. With reduced
  // motion the photo does not fly, so they are simply there.
  const from = useLanded(slug);
  const still = useReducedMotion() ?? false;
  const flew = from !== null && images.length > 0 && !still;
  return (
    <ProductGallery
      images={images}
      name={name}
      // Grown from a card, it opens on the photo the card showed, with the card's file under it until its own is in.
      start={from !== null && from.photo < images.length ? from.photo : start}
      ready={from?.src || undefined}
      photo="rounded-card bg-surface"
      slide="w-full"
      strip
      behind={(image) => <PhotoGlow image={image} />}
      morph={photoMorph(slug)}
      overlay={
        <LazyMotion features={domAnimation}>
          <m.div
            className="flex gap-2"
            initial={flew ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ delay: duration.cardToPage, duration: duration.popover, ease: ease.out }}
          >
            <SaveHeart slug={slug} name={name} variant="card" className={ROUND} />
            <ShareButton name={name} />
          </m.div>
        </LazyMotion>
      }
    />
  );
}
