"use client";

import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";

import { useAfterPageLoad } from "@/lib/use-after-paint";

// WebGL only in the browser, after the words have painted (on phones, after the whole page has loaded).
const InkField = dynamic(() => import("./ink-field").then((m) => m.InkField), { ssr: false });

/** The ink field behind the opening words, loaded once the page is up. */
export function InkHero({ className }: { className?: string }) {
  const still = useReducedMotion() ?? false;
  const ready = useAfterPageLoad();
  return ready ? <InkField still={still} className={className} /> : null;
}
