"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MARK = "v2Sheet";
// Long enough for the browser's own step back, short enough that a sheet never feels stuck if the step never lands.
const STEP_WAIT = 400;

const ours = () => (window.history.state as Record<string, unknown> | null)?.[MARK] === true;

/**
 * The new store's sheets answer the phone's Back like the phone's own sheets do (Phase 19c): opening one adds a step to
 * the history, so Back closes it and stays on the page. Esc, the close button or a tap outside take that step away
 * again. leave() closes it for a link inside, which opens with replace so it takes the sheet's step, and Back from there
 * returns to the page the sheet was opened on. A step left behind (a reload with the sheet open, a reopen before a slow
 * page has arrived) is used again by the next opening, so steps never pile up. The history is changed in the handlers,
 * never in an effect, so React's double run in development cannot close a sheet that just opened.
 */
export function useSheetHistory() {
  const [open, setOpen] = useState(false);
  // A step back is on its way: a second close (a double tap on the cross, Esc twice) would step off the page.
  const stepping = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  const closed = useCallback(() => {
    stepping.current = false;
    window.clearTimeout(timer.current);
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("popstate", closed);
    return () => window.removeEventListener("popstate", closed);
  }, [open, closed]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onOpenChange = useCallback(
    (next: boolean) => {
      if (stepping.current) return;
      if (next) {
        // Keeps Next's own state on the step, so its router still knows the page when Back lands on it.
        if (!ours()) window.history.pushState({ ...(window.history.state as object | null), [MARK]: true }, "");
        setOpen(true);
      } else if (ours()) {
        stepping.current = true;
        window.history.back(); // the popstate above closes it
        timer.current = window.setTimeout(closed, STEP_WAIT);
      } else {
        setOpen(false);
      }
    },
    [closed],
  );

  const leave = useCallback(() => setOpen(false), []);

  return { open, onOpenChange, leave };
}
