"use client";

import { animate } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { ProductImage as Photo } from "@/lib/api/products";
import { ownCopy } from "@/lib/media-url";
import { useResolvedTheme } from "@/lib/theme/theme-store";

import { ease } from "../motion";
import { H, W, washed } from "./wash-colours";

/**
 * The photo's colours spread over the page behind the piece, as a music player spreads its cover (owner, 1 Jan 2027).
 * It follows the photo in view, stays with the window while the piece is on screen, and ends softly with it.
 * Put it anywhere inside the piece's <article>: it lies behind all of it, where the held photos cannot clip it.
 */
export function PhotoWash({ image }: { image: Photo }) {
  const here = useRef<HTMLSpanElement>(null);
  const [piece, setPiece] = useState<Element | null>(null);
  useEffect(() => setPiece(here.current?.closest("article") ?? null), []);
  const theme = useResolvedTheme();
  return (
    <>
      <span ref={here} hidden />
      {piece
        ? createPortal(
            // Up behind the header, and as wide as the window. Her side has moving colours of its own there.
            <div aria-hidden className="pointer-events-none absolute -top-(--header) bottom-0 left-1/2 -z-10 w-screen -translate-x-1/2 women:hidden print:hidden">
              <div className="sticky top-0 h-lvh max-h-full">
                <Sheet src={ownCopy(image)} dark={theme === "dark"} />
              </div>
            </div>,
            piece,
          )
        : null}
    </>
  );
}

/**
 * The colours themselves. One small canvas, already soft, so the page only stretches it: no filter to work out as it
 * scrolls. A new photo's colours run out of the ones on show, so the page never goes plain in between.
 */
function Sheet({ src, dark }: { src: string; dark: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef<Uint8ClampedArray | null>(null);
  useEffect(() => {
    let run: { stop: () => void } | undefined;
    const photo = new Image();
    photo.onload = () => {
      const pen = canvas.current?.getContext("2d", { willReadFrequently: true });
      const small = document.createElement("canvas");
      [small.width, small.height] = [W, H];
      const reader = small.getContext("2d");
      if (!pen || !reader) return;
      reader.drawImage(photo, 0, 0, W, H);
      let to: Uint8ClampedArray;
      try {
        to = washed(reader.getImageData(0, 0, W, H).data, dark);
      } catch {
        // A photo from elsewhere may not be read: the page keeps the colour it has.
        return;
      }
      // The first one comes up out of the page.
      const from = shown.current?.slice() ?? to.map((v, i) => (i % 4 === 3 ? 0 : v));
      const sheet = pen.createImageData(W, H);
      run = animate(0, 1, {
        duration: 0.8,
        ease: ease.out,
        onUpdate: (at) => {
          for (let i = 0; i < to.length; i++) sheet.data[i] = from[i] + (to[i] - from[i]) * at;
          pen.putImageData(sheet, 0, 0);
          shown.current = sheet.data;
        },
      });
    };
    photo.src = src;
    return () => {
      photo.onload = null;
      run?.stop();
    };
  }, [src, dark]);
  return <canvas ref={canvas} width={W} height={H} className="size-full [mask-image:linear-gradient(to_bottom,#000_65%,transparent)]" />;
}
