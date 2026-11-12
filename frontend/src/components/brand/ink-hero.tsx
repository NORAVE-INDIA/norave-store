"use client";

import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";

// WebGL only in the browser, after the words have painted.
const InkField = dynamic(() => import("./ink-field").then((m) => m.InkField), { ssr: false });

/** The ink field behind the opening words, loaded once the page is up. */
export function InkHero({ className }: { className?: string }) {
  const still = useReducedMotion() ?? false;
  return <InkField still={still} className={className} />;
}
