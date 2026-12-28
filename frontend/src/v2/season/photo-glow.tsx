"use client";

import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { ProductImage as Photo } from "@/lib/api/products";
import { useGlow } from "@/lib/season-look";
import { ease } from "@/v2/motion";

/**
 * The lamp behind a piece's photo (W4): the photo's own colours, out of focus and warmed by the season's light, so a
 * white photo glows gold instead of grey. It changes with the photo.
 */
export function PhotoGlow({ image }: { image: Photo }) {
  const lit = useGlow("product") !== null;
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {lit ? (
          <Lamp key={image.sources[0].src} src={image.sources[0].src} />
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}

/** Small on purpose: it is only ever seen out of focus. */
const W = 32;
const H = 40;

/**
 * One photo's light, painted from its small copy, which the page already has. Painted and not a second photo, so the
 * browser does not take it for the page's main picture and count the page as slow.
 */
function Lamp({ src }: { src: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    const photo = new Image();
    photo.onload = () => {
      const pen = canvas.current?.getContext("2d");
      if (!pen) return;
      const scale = Math.max(W / photo.naturalWidth, H / photo.naturalHeight);
      const [w, h] = [photo.naturalWidth * scale, photo.naturalHeight * scale];
      pen.drawImage(photo, (W - w) / 2, (H - h) / 2, w, h);
      setPainted(true);
    };
    photo.src = src;
    return () => void (photo.onload = null);
  }, [src]);
  return (
    <m.div
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: painted ? 1 : 0, transition: { duration: 0.7, ease: ease.out } }}
      exit={{ opacity: 0, transition: { duration: 0.45, ease: ease.inOut } }}
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 aspect-[4/5] opacity-90 blur-2xl print:hidden"
    >
      <canvas ref={canvas} width={W} height={H} className="size-full rounded-card" />
      {/* Her photos are blush and turquoise already: by day the light brightens them, where multiplied it would muddy them. */}
      <div className="absolute inset-0 rounded-card bg-(--season-light) mix-blend-multiply [[data-side=women][data-theme=light]_&]:mix-blend-screen" />
    </m.div>
  );
}
