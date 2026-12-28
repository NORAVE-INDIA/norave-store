import { formatPrice, piecePrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

/** The whole percent off the MRP, rounded down so it never promises more than the saving, or null when there is none. */
export function percentOff(paise: number, mrp: number | null): number | null {
  if (mrp === null || mrp <= paise) return null;
  // Whole numbers first: (29000 / 100000) * 100 is 28.999… in floating point and would read 28% off.
  const off = Math.floor(((mrp - paise) * 100) / mrp);
  return off >= 1 ? off : null;
}

type Props = { paise: number; mrp: number | null; onPhoto?: boolean; className?: string };

/**
 * A price in the new store (Phase 19b kit, first used by the 19d story reel): the ₹ price, the MRP struck through and
 * the percent off in the sale red. On a photo every part stays light, so it reads on any picture.
 */
export function Price({ paise, mrp, onPhoto = false, className }: Props) {
  const off = percentOff(paise, mrp);
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2.5 gap-y-1 tabular-nums", className)}>
      <span className="font-semibold">{piecePrice(paise)}</span>
      {off !== null && mrp !== null ? (
        <>
          <s className={onPhoto ? "opacity-70" : "text-muted-foreground"}>
            <span className="sr-only">MRP </span>
            {formatPrice(mrp)}
          </s>
          <span className={cn("font-semibold", !onPhoto && "text-sale")}>{off}% off</span>
        </>
      ) : null}
    </p>
  );
}
