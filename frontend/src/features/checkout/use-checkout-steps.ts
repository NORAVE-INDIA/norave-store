"use client";

import { useEffect, useRef, useState } from "react";

type CheckoutStage = "you" | "address" | "pay";

/** The browser history entry each step past Address adds, so Back returns to Address. */
const HASH: Record<Exclude<CheckoutStage, "address">, string> = { you: "#you", pay: "#pay" };
/** A step's own entry; any other address mark (a skip link's) is not one. */
const isStep = (hash: string) => hash === HASH.you || hash === HASH.pay;

/** Set while sign in or the welcome stands as checkout's You step (U1), so checkout opens on You once signed in. */
const FROM_SIGN_IN = "norave.checkout-from-sign-in";
/** A mark older than this is from a sign in left long ago, not the one just done. */
const FROM_SIGN_IN_MS = 30 * 60_000;

/** Called by the sign in step of checkout: the next checkout in this tab opens on You. */
export function markSignInFromCheckout() {
  try {
    sessionStorage.setItem(FROM_SIGN_IN, String(Date.now()));
  } catch {
    // Storage refused: checkout simply opens on Address.
  }
}

/** Whether this tab was asked to sign in on its way to checkout a while ago and has not reached checkout yet. */
export function headingToCheckout(): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(FROM_SIGN_IN)) < FROM_SIGN_IN_MS;
  } catch {
    return false;
  }
}

/** Whether this checkout follows a sign in from checkout, read once: the mark is removed as it is read. */
function cameFromSignIn(): boolean {
  const came = headingToCheckout();
  try {
    sessionStorage.removeItem(FROM_SIGN_IN);
  } catch {
    // Storage refused: there was no mark either.
  }
  return came;
}

/**
 * Checkout one step at a time (the new store), the steps as buttons in the header: You, Address and Pay, opening on Address (on You
 * just after signing in from checkout). You and Pay
 * each add an entry to the browser history over Address, so the browser Back, the Address tab and Change all return
 * to Address, and the step that opens takes the focus. `wait` is why Pay cannot open yet (no address chosen, or a form
 * open), empty when it can; `busy` is a payment under way, when nothing moves. `say` shows or clears the checkout's one
 * problem line. Off (`stepped` false), every step is open.
 */
export function useCheckoutSteps({
  stepped,
  wait,
  busy,
  say,
}: {
  stepped: boolean;
  wait: string;
  busy: boolean;
  say: (problem: string) => void;
}) {
  const [stage, setStage] = useState<CheckoutStage>("address");
  const pushed = useRef(false);
  const moved = useRef(false);
  // What Address says once Back has opened it: why Pay waits, or nothing.
  const note = useRef("");
  // Read by the Back and Forward listener, which is set up once.
  const now = useRef({ wait, busy, say });
  useEffect(() => {
    now.current = { wait, busy, say };
  }, [wait, busy, say]);

  useEffect(() => {
    if (!stepped) return;
    // A reload on You or Pay starts again at Address, so the shopper looks the address over once more.
    if (isStep(window.location.hash))
      history.replaceState(history.state, "", window.location.pathname + window.location.search);
    const onBack = () => {
      const hash = window.location.hash;
      // A payment under way keeps Pay open: the window it opened still belongs to the address on screen.
      if (now.current.busy && hash !== HASH.pay) return history.pushState(history.state, "", HASH.pay);
      // Forward to Pay with an address form open would hide the form it waits for.
      const to: CheckoutStage = hash === HASH.you ? "you" : hash === HASH.pay && !now.current.wait ? "pay" : "address";
      moved.current = true;
      // A step's entry that fell back to Address is still an entry over Address: the next step reuses it and Back
      // leaves it, so the history never grows a dead step.
      pushed.current = isStep(hash);
      // A payment problem belongs to Pay; it never follows the shopper to another step. Pay that could not open
      // says why.
      now.current.say(note.current || (hash === HASH.pay && to === "address" ? now.current.wait : ""));
      note.current = "";
      setStage(to);
    };
    window.addEventListener("popstate", onBack);
    // Just signed in from checkout (U1): open on You, the step the sign in stood for. It adds no history entry: the
    // move here from sign in is still settling and would write over it, and Back from the first step leaves checkout.
    if (cameFromSignIn()) {
      moved.current = true;
      setStage("you"); // eslint-disable-line react-hooks/set-state-in-effect -- the mark is in this tab's storage, read only in the browser
    }
    // The tabs keep the page's place themselves; the browser's own memory of it would scroll away under the bar
    // at the foot.
    const restore = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => {
      window.removeEventListener("popstate", onBack);
      history.scrollRestoration = restore;
    };
  }, [stepped]);

  // The steps sit in the header, always in sight; the page stays put when the open step's top is already in view
  // (walk, 10 Dec 2026), and Continue or Back from further down brings the new step's top up under the header, so it
  // is read from its start. The step takes the focus, so a keyboard and a screen reader start where the shopper now is.
  useEffect(() => {
    if (!moved.current) return;
    const step = document.getElementById("checkout-step");
    if (step) {
      const r = step.getBoundingClientRect();
      const bar = document.querySelector("[data-pay-bar]")?.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(step).scrollMarginTop) || 0;
      if (r.top < top || r.top > (bar?.height ? bar.top : window.innerHeight)) step.scrollIntoView({ block: "start" });
    }
    document.getElementById(stage === "pay" ? "step-3" : stage === "you" ? "step-1" : "step-2")?.focus({ preventScroll: true });
  }, [stage]);

  /** Opens a step from its button, Continue or Change. Pay before it can open opens Address, with the reason. */
  const go = (want: CheckoutStage) => {
    const problem = want === "pay" ? wait : "";
    const to = problem ? "address" : want;
    if (busy || to === stage) return problem ? say(problem) : undefined;
    say(problem);
    moved.current = true;
    if (to === "address") {
      // Back through the browser when a step added its entry, so Back, the tab and Change never disagree.
      if (pushed.current) {
        note.current = problem;
        // Back lands a moment later; a second tap before then must not go back again, out of checkout.
        pushed.current = false;
        return history.back();
      }
      return setStage("address");
    }
    // One entry over Address at most: You to Pay swaps it, and a Forward that stayed on Address reuses it.
    if (isStep(window.location.hash)) history.replaceState(history.state, "", HASH[to]);
    else history.pushState(history.state, "", HASH[to]);
    pushed.current = true;
    setStage(to);
  };

  const open = (s: CheckoutStage) => !stepped || stage === s;
  return { showYou: open("you"), showAddress: open("address"), showPay: open("pay"), stage, go };
}
