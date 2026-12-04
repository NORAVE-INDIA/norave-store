import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

/**
 * A line's price: the plain total, or, when a redeem code takes something off, the old total struck through above
 * the new one. A screen reader hears "was" and "now".
 */
export function LinePrice({ total, saving = 0, className }: { total: number; saving?: number; className?: string }) {
  if (saving <= 0) return <span className={cn("tabular-nums", className)}>{formatPrice(total)}</span>;
  return (
    <span className={cn("flex shrink-0 flex-col items-end tabular-nums", className)}>
      <s className="text-xs text-muted-foreground decoration-current/60">
        <span className="sr-only">Was </span>
        {formatPrice(total)}
      </s>
      <span>
        <span className="sr-only">now </span>
        {formatPrice(total - saving)}
      </span>
    </span>
  );
}

/** A code's saving as a total line shows it, for example "−₹300" (a true minus sign, never a dash). */
export function savingWords(paise: number): string {
  return `−${formatPrice(paise)}`;
}
