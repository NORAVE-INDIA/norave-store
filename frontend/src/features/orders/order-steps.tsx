import { ProductImage } from "@/components/shared/product-image";
import { ORDER_STEPS } from "@/lib/api/checkout";
import type { ProductImage as ProductImageData } from "@/lib/api/products";
import { cn } from "@/lib/utils";

/**
 * The four steps of an order, Confirmed to Delivered, as a hairline with a dot per step (S10a1-2): done steps in ink,
 * the step it is on ringed, the rest quiet. Each step may carry its day underneath.
 */
export function OrderSteps({ step, times = [], className }: { step: number; times?: (string | null)[]; className?: string }) {
  return (
    <ol aria-label="Where your order is" className={cn("grid list-none grid-cols-4", className)}>
      {ORDER_STEPS.map((label, i) => {
        const done = i < step;
        const now = i === step;
        return (
          <li key={label} aria-current={now ? "step" : undefined} className="relative min-w-0 pt-5 pr-2">
            {i < ORDER_STEPS.length - 1 ? (
              <span aria-hidden className={cn("absolute top-1 left-0 right-0 h-px", done ? "bg-foreground" : "bg-border-strong")} />
            ) : null}
            <span
              aria-hidden
              className={cn(
                "absolute top-0 left-0 size-2.5 rounded-full border",
                done && "border-foreground bg-foreground",
                now && "border-foreground bg-background ring-4 ring-foreground/10",
                // In the new store the step it is on is a filled dot in the house highlight with a soft halo, as the category
                // rings mark where you are. Delivered is the journey's end, so it settles in ink like the steps before it.
                now && (i === ORDER_STEPS.length - 1 ? "v2:bg-foreground v2:ring-0" : "v2:border-highlight-fill v2:bg-highlight-fill v2:ring-highlight-fill/15"),
                !done && !now && "border-border-strong bg-background",
              )}
            />
            <span className={cn("block text-xs", done || now ? "text-foreground" : "text-muted-foreground")}>
              {label}
              <span className="sr-only">{done ? ", done" : now ? ", where it is now" : ", still to come"}</span>
            </span>
            {times[i] ? <span className="block truncate text-[0.7rem] text-muted-foreground tabular-nums">{times[i]}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** A piece's photo in the store's 4:5 frame, or its first letter on the quiet surface when it has none. */
export function PiecePhoto({ image, name, sizes, faded, priority, className }: {
  image: ProductImageData | null;
  /** The main photo of the screen, loaded at once (the first order on Your orders). */
  priority?: boolean;
  name: string;
  sizes: string;
  faded?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative aspect-[4/5] shrink-0 overflow-hidden rounded-sm bg-muted v2:rounded-inner", className)}>
      {image ? (
        <ProductImage image={image} sizes={sizes} priority={priority} className={cn("size-full object-cover", faded && "opacity-50 grayscale")} />
      ) : (
        <span aria-hidden className="absolute inset-0 grid place-items-center font-luxe text-2xl text-muted-foreground">
          {name.charAt(0)}
        </span>
      )}
    </div>
  );
}
