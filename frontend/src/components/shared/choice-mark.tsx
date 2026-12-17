import { Check, Circle, CircleCheck, Plus } from "lucide-react";

import { cn } from "@/lib/utils";

const MARK = "absolute inset-0 size-full transition-[opacity,scale] duration-(--duration-fast) motion-reduce:transition-none";

/**
 * The icon on a chip, so every chip carries one like every button: a plus that turns into a tick for chips where
 * several can be picked (filters), a ring that fills with a tick for one pick (a size). Both icons sit in the chip and
 * cross fade, so a row of fourteen sizes holds no motion state per chip.
 */
export function ChoiceMark({ on, one = false, className }: { on: boolean; one?: boolean; className?: string }) {
  const [Off, On] = one ? [Circle, CircleCheck] : [Plus, Check];
  return (
    <span aria-hidden className={cn("relative inline-block size-3.5 shrink-0", className)}>
      <Off strokeWidth={1.5} className={cn(MARK, on ? "scale-50 opacity-0" : "opacity-100")} />
      <On strokeWidth={1.75} className={cn(MARK, on ? "opacity-100" : "scale-50 opacity-0")} />
    </span>
  );
}
