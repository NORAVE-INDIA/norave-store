"use client";

import { Check, Share } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { SaveHeart } from "@/features/account/save-heart";
import { ProductGallery } from "@/features/products/product-gallery";
import type { ProductImage } from "@/lib/api/products";
import { cn } from "@/lib/utils";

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

/** The photos in the new store (Phase 19f1): rounded, full width swipes with dots, and the heart and Share on the photo. */
export function V2Gallery({ images, name, slug }: { images: ProductImage[]; name: string; slug: string }) {
  return (
    <ProductGallery
      images={images}
      name={name}
      photo="rounded-card bg-surface"
      slide="w-full"
      dots
      overlay={
        <>
          <SaveHeart slug={slug} name={name} variant="card" className={ROUND} />
          <ShareButton name={name} />
        </>
      }
    />
  );
}
