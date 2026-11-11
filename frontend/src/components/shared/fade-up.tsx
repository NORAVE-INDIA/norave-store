"use client";

import { motion, useReducedMotion } from "motion/react";

import { duration, ease, fadeUp } from "@/lib/motion";

/** One slow, soft entrance for an opening section. Nothing moves with reduced motion. */
export function FadeUp({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      variants={fadeUp}
      initial="hidden"
      animate="show"
      transition={{ duration: duration.slow, ease, delay }}
    >
      {children}
    </motion.div>
  );
}
