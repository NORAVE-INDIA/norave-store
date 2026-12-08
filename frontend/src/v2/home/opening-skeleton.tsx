import { cn } from "@/lib/utils";

/** The opening's grid: the words and the reel side by side on a computer. Kept out of the client reel so the page can read it. */
export const OPENING_GRID = "container-page grid gap-6 pt-3 md:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] md:items-center md:gap-14 md:pt-8";

/** The reel card's height: tall on a phone yet clear of the dock, held within the screen on a computer. */
export const CARD_HEIGHT = "h-[max(26rem,calc(100svh-17rem))] md:h-[min(calc(100svh-12rem),44rem)]";

/**
 * The Aurora opening's grid, its two columns when the hat stands beside the words, and the hat's box (first and small
 * enough on a phone for the words and the arrow to fit the screen, on the words' right on a computer). The hat draws
 * wider than its box, so the grid clips it sideways, as today's store does. Kept here so the skeleton has the same shape.
 */
export const AURORA_GRID = "container-page grid items-center gap-2 overflow-x-clip pt-2 pb-8 md:pt-10 md:pb-10";
export const AURORA_WITH_HAT = "md:grid-cols-2 md:gap-10";
export const HAT_BOX = "order-1 mx-auto size-56 sm:size-96 md:order-2 md:size-[min(36rem,44vw)]";

/**
 * The new home page's opening while it loads: the Aurora opening's shape, the hat's place and the words' place held
 * empty, as the owner asked for the opening (no grey bars where the headline will rise, 15 Nov 2026). The page then
 * fills it without a jump.
 */
export function OpeningSkeleton() {
  return (
    <div aria-busy aria-label="Loading" className={cn(AURORA_GRID, AURORA_WITH_HAT)}>
      <div className="order-2 h-60 md:order-1 md:h-80" />
      <div className={HAT_BOX} />
    </div>
  );
}
