"use client";

import Image from "next/image";
import { domAnimation, LazyMotion, m, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef } from "react";

import { Ornament } from "@/components/shared/ornament";
import { cn } from "@/lib/utils";

type Props = {
  /** A photograph published from Mission Control's media library. */
  image: string;
  alt: string;
  /** Which part of the photo stays in frame, a CSS object position. */
  focus?: string;
  /** Words laid over the photo, all from Mission Control, already rendered from their Markdown. */
  eyebrow?: React.ReactNode;
  line?: React.ReactNode;
  /** Load the photo at once. Set it when the photo is the first thing on the page. */
  priority?: boolean;
  className?: string;
};

const SPRING = { stiffness: 140, damping: 22, mass: 0.6 };

/**
 * A full width photograph in depth: the photo sinks and slowly zooms as the page
 * scrolls while the words rise away, and the pointer tilts the plate a few
 * degrees. Still for people who ask for less motion.
 */
export function PhotoPlate({ image, alt, focus = "50% 50%", eyebrow, line, priority, className }: Props) {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const photoY = useTransform(scrollYProgress, [0, 1], ["-8%", "8%"]);
  const photoScale = useTransform(scrollYProgress, [0, 1], [1.12, 1.02]);
  const wordsY = useTransform(scrollYProgress, [0, 1], ["30%", "-30%"]);

  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const tiltX = useSpring(useTransform(py, [-0.5, 0.5], [2, -2]), SPRING);
  const tiltY = useSpring(useTransform(px, [-0.5, 0.5], [-3, 3]), SPRING);
  const onMove = (e: React.PointerEvent<HTMLElement>) => {
    if (still || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };

  return (
    <LazyMotion features={domAnimation}>
      <section
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={() => (px.set(0), py.set(0))}
        className={cn("relative isolate overflow-hidden bg-ink [perspective:1400px]", className)}
      >
        <m.div className="absolute inset-0 [transform-style:preserve-3d]" style={still ? undefined : { rotateX: tiltX, rotateY: tiltY }}>
          <m.div className="absolute -inset-[6%]" style={still ? undefined : { y: photoY, scale: photoScale }}>
            <Image src={image} alt={alt} fill priority={priority} unoptimized sizes="100vw" className="object-cover" style={{ objectPosition: focus }} />
          </m.div>
          <div className="photo-scrim film-grain absolute inset-0" />
          {eyebrow || line ? (
            <m.div
              className="on-photo relative z-10 flex h-full flex-col items-center justify-end gap-5 px-6 pb-14 text-center [transform:translateZ(40px)] sm:pb-20"
              style={still ? undefined : { y: wordsY }}
            >
              {eyebrow ? <p className="tracking-label text-[0.65rem] uppercase opacity-80">{eyebrow}</p> : null}
              {line ? <div className="font-luxe max-w-2xl text-3xl leading-tight font-light text-balance sm:text-5xl">{line}</div> : null}
              <Ornament className="text-current opacity-80 [&_span]:bg-current" />
            </m.div>
          ) : null}
        </m.div>
      </section>
    </LazyMotion>
  );
}
