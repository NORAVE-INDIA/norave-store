import { cn } from "@/lib/utils";

/**
 * One slow, soft entrance for an opening section. Pure CSS, so it starts at
 * first paint even before JavaScript loads (no invisible text on a slow
 * phone), and it does not move at all with reduced motion.
 */
export function FadeUp({ children, delay = false, className }: { children: React.ReactNode; delay?: boolean; className?: string }) {
  return <div className={cn("animate-fade-up", delay && "animate-delay-short", className)}>{children}</div>;
}
