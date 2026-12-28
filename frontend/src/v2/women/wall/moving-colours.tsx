"use client";

import { domAnimation, LazyMotion, m } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { useResolvedTheme } from "@/lib/theme/theme-store";

import { duration, ease } from "../../motion";
import type { Field } from "./colour-field";

/** Someone who asked their device for more contrast or less data gets her colours standing still. */
export const wantsCalm = () =>
  matchMedia("(prefers-contrast: more)").matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** The moving picture, filling its box and fading in over the still one there: the wall behind her pages, and the door on his. */
export function MovingColours({ still }: { still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field | null>(null);
  const night = useResolvedTheme() === "dark";
  const now = useRef({ night, still });
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    now.current = { night, still };
    field.current?.night(night);
    field.current?.still(still);
  }, [night, still]);
  useEffect(() => {
    let gone = false;
    import("./colour-field").then(
      ({ startField }) => {
        if (gone || !canvas.current) return;
        field.current = startField(canvas.current, now.current);
        setPainted(true);
      },
      () => {}, // the connection dropped; the still wall stays
    );
    return () => {
      gone = true;
      field.current?.stop();
      field.current = null;
    };
  }, []);

  return (
    <LazyMotion features={domAnimation}>
      <m.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: painted ? 1 : 0 }} transition={{ duration: duration.cardToPage * 4, ease: ease.inOut }}>
        <canvas ref={canvas} className="size-full" />
      </m.div>
    </LazyMotion>
  );
}
