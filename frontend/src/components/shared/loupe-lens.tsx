"use client";

import { useEffect, useRef, useState } from "react";

import { createUpscaler, type LoupeView, type Upscaler } from "@/lib/upscale/loupe-upscaler";

/** Screen pixel density the loupe draws at; past two the eye gains nothing and the card works harder. */
const dpr = () => Math.min(2, window.devicePixelRatio || 1);

/**
 * The inside of the loupe: the browser's own magnified photo at once, then, as soon as the photo is loaded, the
 * sharper upscaled one drawn over it on the graphics card. Where that cannot run, the browser's picture stays.
 */
export function LoupeLens({ src, view, shift }: { src: string; view: LoupeView; shift: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const upscaler = useRef<Upscaler | null>(null);
  const latest = useRef(view);
  const [sharp, setSharp] = useState(false);

  useEffect(() => {
    latest.current = view;
    upscaler.current?.draw(view, dpr());
  }, [view]);

  useEffect(() => {
    let gone = false;
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    img
      .decode()
      .then(() => {
        const el = canvas.current;
        if (gone || !el) return;
        const up = createUpscaler(el, img);
        if (!up) return;
        upscaler.current = up;
        up.draw(latest.current, dpr());
        setSharp(true);
      })
      .catch(() => {});
    return () => {
      gone = true;
      upscaler.current?.dispose();
      upscaler.current = null;
    };
  }, [src]);

  return (
    <>
      <span
        className="absolute top-1/2 left-1/2 bg-cover bg-center bg-no-repeat"
        style={{ width: view.w * view.zoom, height: view.h * view.zoom, backgroundImage: `url("${src}")`, transform: shift }}
      />
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" style={{ opacity: sharp ? 1 : 0 }} />
    </>
  );
}
