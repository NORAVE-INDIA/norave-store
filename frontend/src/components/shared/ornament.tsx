import { cn } from "@/lib/utils";

/** Hairline, small diamond, hairline: the brand's one ornament. */
export function Ornament({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("flex items-center gap-4 text-ink", className)}>
      <span className="h-px w-10 bg-border-strong sm:w-16" />
      <span className="size-1.5 rotate-45 bg-ink" />
      <span className="h-px w-10 bg-border-strong sm:w-16" />
    </div>
  );
}
