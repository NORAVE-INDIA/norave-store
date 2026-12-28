/**
 * Whether the header is out of the way of a shopper scrolling down (components/layout/header-bar.tsx). Kept as a mark on
 * the page, so styles (header-away: and under-header in globals.css) and the bag's light read the same answer.
 */
const MARK = "data-header-away";

export const headerAway = (): boolean => document.documentElement.hasAttribute(MARK);

export const setHeaderAway = (away: boolean) => {
  document.documentElement.toggleAttribute(MARK, away);
};
