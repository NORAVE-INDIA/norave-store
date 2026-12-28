import { animate } from "motion/react";

import { setHeaderAway } from "@/lib/header-away";
import { ease } from "@/v2/motion";

/** Seconds from the tap to the bag. */
const FLIGHT = 0.45;

const middle = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/**
 * A light leaves the button at the tap and lands on the bag (W4), so it fills the wait for the store's answer instead
 * of adding to it. Done when it has landed, or at once when there is no bag on the page to fly to.
 */
export function flyToBag(from: Element): Promise<void> {
  const bag = [...document.querySelectorAll("[data-bag-target]")].find((el) => el.getClientRects().length > 0);
  if (!bag || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const a = middle(from);
  const b = middle(bag);
  // A bag in the header that is away: the header comes back, and the light lands where the bag will stand.
  const header = bag.closest("header");
  if (header) {
    b.y -= Math.min(header.getBoundingClientRect().top, 0);
    setHeaderAway(false);
  }
  const light = document.createElement("span");
  light.className = "season-spark";
  light.setAttribute("aria-hidden", "true");
  document.body.append(light);
  // Across evenly and up with a start, so it travels in a curve.
  const flight = animate(
    light,
    { x: [a.x, b.x], y: [a.y, b.y], scale: [0.6, 1.3, 0.7], opacity: [0, 1, 1, 0.2] },
    { duration: FLIGHT, ease: ease.inOut, y: { duration: FLIGHT, ease: ease.out } },
  );
  // A page put in the background stops drawing; the bag still opens.
  const late = new Promise((done) => setTimeout(done, (FLIGHT + 0.15) * 1000));
  return Promise.race([flight, late]).then(() => {
    flight.stop();
    light.remove();
  });
}
