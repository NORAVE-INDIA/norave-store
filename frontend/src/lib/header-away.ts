/**
 * How far the header is out of the way of a shopper scrolling down (components/layout/header-bar.tsx): 0 is all there, 1
 * all gone. Kept on the page as --header-gone, so the header, the slim buy bar and what is held under the header
 * (globals.css) all move as one.
 */
const GONE = "--header-gone";
/** How long a move takes: nothing while it follows a finger, a moment when it moves by itself. */
const PACE = "--header-pace";

export const headerGone = (): number => Number(document.documentElement.style.getPropertyValue(GONE));

const put = (gone: number, pace: string) => {
  // Already so for most of a scroll: the page is not drawn again for nothing.
  if (gone === headerGone()) return;
  const { style } = document.documentElement;
  style.setProperty(PACE, pace);
  style.setProperty(GONE, String(gone));
};

/** Puts the header exactly there, at the speed of the scroll that asks. */
export const followScroll = (gone: number) => put(gone, "0s");

/** The header leaves or comes back by itself; leaving is quicker. */
export const setHeaderAway = (away: boolean) => put(away ? 1 : 0, away ? "200ms" : "300ms");
