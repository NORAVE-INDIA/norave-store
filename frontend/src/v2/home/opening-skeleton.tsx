import { cn } from "@/lib/utils";

/** The opening's grid: the words and the reel side by side on a computer. Kept out of the client reel so the page can read it. */
export const OPENING_GRID = "container-page grid gap-6 pt-3 md:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] md:items-center md:gap-14 md:pt-8";

/** The reel card's height: tall on a phone yet clear of the dock, held within the screen on a computer. */
export const CARD_HEIGHT = "h-[max(26rem,calc(100svh-17rem))] md:h-[min(calc(100svh-12rem),44rem)]";

/**
 * The new home page's opening while it loads: the card's shape in its place, with nothing drawn in it, as the owner
 * asked for the opening (no grey bars where the headline will rise, 15 Nov 2026). The page then fills it without a jump.
 */
export function OpeningSkeleton() {
  return (
    <div aria-busy aria-label="Loading" className={OPENING_GRID}>
      <div className="hidden md:block" />
      <div className={cn(CARD_HEIGHT, "rounded-card bg-surface shadow-lift")} />
    </div>
  );
}
