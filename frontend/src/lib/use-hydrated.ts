import { useSyncExternalStore } from "react";

const noChange = () => () => {};

/**
 * False while the page is drawn on the server and as the browser takes it over, true after. For anything only the
 * browser knows (the bag, its storage) that may already be known by then, so the two drawings always match.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noChange, () => true, () => false);
}
