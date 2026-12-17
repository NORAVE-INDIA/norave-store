import { animate } from "motion/react";

import { duration, ease, spring } from "@/lib/motion";

/** Where each card stood on the page (not the screen, so a page that grows shorter never skews it), by its slug. */
export type Places = Map<string, { x: number; y: number }>;

/** At most this many new cards wait their turn; the rest come in with the last of them. */
const STAGGERED = 8;

const cardsOf = (grid: HTMLElement, slugs: string[]) =>
  slugs.flatMap((slug, i) => {
    const el = grid.children[i];
    return el instanceof HTMLElement ? [{ slug, el, box: el.getBoundingClientRect() }] : [];
  });

function pose(el: HTMLElement, opacity: number, transform: string) {
  el.style.opacity = String(opacity);
  el.style.transform = transform;
}

/** The grid's cards are its first children, in the order of the list. */
export function placesOf(grid: HTMLElement | null, slugs: string[]): Places {
  const out: Places = new Map();
  if (grid) for (const c of cardsOf(grid, slugs)) out.set(c.slug, { x: c.box.left + scrollX, y: c.box.top + scrollY });
  return out;
}

/**
 * After new picks every card in view finds its place like the piece of a puzzle, one after another: a card that moved
 * slides from where it stood, a card that stayed lifts and snaps back, a new card settles in. So the shopper always sees
 * that the list changed, even when the cards in view did not. Only cards on screen move, through Motion on the card
 * itself, so a long list never holds animation state per card. Cards that left are simply gone.
 */
export function shuffle(grid: HTMLElement, slugs: string[], from: Places): void {
  let k = 0;
  for (const { slug, el, box } of cardsOf(grid, slugs)) {
    if (box.bottom < 0 || box.top > innerHeight) continue;
    const delay = Math.min(k++, STAGGERED) * 0.05;
    const was = from.get(slug);
    const dx = was ? was.x - (box.left + scrollX) : 0;
    const dy = was ? was.y - (box.top + scrollY) : 0;
    // A card that comes from far off screen would only streak past; it settles in like a new one.
    // Each card takes its first pose at once, so it never shows in its new place while it waits its turn.
    if (!was || Math.abs(dy) >= innerHeight) {
      pose(el, 0, "scale(0.9)");
      animate(el, { opacity: [0, 1], scale: [0.9, 1] }, { duration: duration.base, ease, delay });
    } else if (dx !== 0 || dy !== 0) {
      pose(el, 1, `translate(${dx}px, ${dy}px)`);
      animate(el, { x: [dx, 0], y: [dy, 0] }, { ...spring, delay });
    } else {
      pose(el, 0.55, "scale(0.95)");
      animate(el, { opacity: [0.55, 1], scale: [0.95, 1] }, { duration: duration.base, ease, delay });
    }
  }
}
