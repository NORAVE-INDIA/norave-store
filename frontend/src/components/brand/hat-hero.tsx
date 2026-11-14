"use client";

import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";
import { useAfterPaint } from "@/lib/use-after-paint";
import { cn } from "@/lib/utils";

// WebGL only runs in the browser, and only after the page has painted.
const HatScene = dynamic(() => import("./hat-scene").then((m) => m.HatScene), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-full opacity-40" />,
});

/** The hero's 3D hat, loaded after the words so the headline is never waiting on it. */
export function HatHero({ className }: { className?: string }) {
  const still = useReducedMotion() ?? false;
  const ready = useAfterPaint();
  return (
    <div className={cn("relative", className)}>
      {ready ? <HatScene still={still} className="absolute -inset-x-[22%] -inset-y-[8%]" /> : <Skeleton className="size-full rounded-full opacity-40" />}
    </div>
  );
}
