/**
 * The new store's motion (Phase 19b, STORE-V2-PLAN.md section 3). Motion answers what the shopper did, or shows
 * where something went; nothing moves because a page scrolled, except the header, which steps out of the way
 * (components/layout/header-bar.tsx, owner 28 Dec 2026). The curves are mirrored for CSS transitions in
 * globals.css (ease-snap, ease-move, ease-drawer). Today's store keeps lib/motion.ts.
 */

export const ease = {
  /** entering, pressing, opening: starts at once, so the tap feels heard */
  out: [0.23, 1, 0.32, 1],
  /** something already on screen moving to a new place */
  inOut: [0.77, 0, 0.175, 1],
  /** sheets and drawers, the curve phones use */
  drawer: [0.32, 0.72, 0, 1],
} as const;

/** Seconds. Everything a shopper touches answers within 0.3; leaving is quicker than arriving. */
export const duration = {
  press: 0.12,
  popover: 0.18,
  tabs: 0.2,
  toast: 0.25,
  cardToPage: 0.28,
  sheetIn: 0.3,
  sheetOut: 0.2,
} as const;

export const spring = {
  /** the chosen chip's frame sliding to it, a price rolling */
  chip: { type: "spring", duration: 0.25, bounce: 0 },
  /** the light on the open category ring, and the Men and Women switch */
  dock: { type: "spring", duration: 0.3, bounce: 0.1 },
  /** photos under the finger: keep the finger's speed, no wobble */
  gallery: { type: "spring", duration: 0.45, bounce: 0 },
} as const;
