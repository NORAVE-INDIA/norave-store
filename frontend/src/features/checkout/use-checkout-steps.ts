"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Checkout one step at a time (the new store): Address, then Pay. Continue adds a `#pay` entry to the browser history,
 * so the browser Back and the folded address's Change both return to Address, and the step that opens takes the
 * focus. `ready` is an address chosen and no form open; `busy` is a payment under way, when nothing moves back.
 * `say` shows or clears the checkout's one problem line. Off (`stepped` false), Address and Pay are both open.
 */
export function useCheckoutSteps({
  stepped,
  ready,
  busy,
  say,
}: {
  stepped: boolean;
  ready: boolean;
  busy: boolean;
  say: (problem: string) => void;
}) {
  const [stage, setStage] = useState<"address" | "pay">("address");
  const pushed = useRef(false);
  const moved = useRef(false);
  // Read by the Back and Forward listener, which is set up once.
  const now = useRef({ ready, busy, say });
  useEffect(() => {
    now.current = { ready, busy, say };
  }, [ready, busy, say]);

  useEffect(() => {
    if (!stepped) return;
    // A reload on Pay starts again at Address, so the shopper looks the address over once more.
    if (window.location.hash === "#pay") history.replaceState(history.state, "", window.location.pathname + window.location.search);
    const onBack = () => {
      const toPay = window.location.hash === "#pay";
      // A payment under way keeps Pay open: the window it opened still belongs to the address on screen.
      if (now.current.busy && !toPay) return history.pushState(history.state, "", "#pay");
      moved.current = true;
      // Forward to Pay with an address form open would hide the form it waits for.
      pushed.current = toPay && now.current.ready;
      // A payment problem belongs to Pay; it never follows the shopper back to the address.
      now.current.say("");
      setStage(pushed.current ? "pay" : "address");
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [stepped]);

  // The step that opens takes the focus, so a keyboard or a screen reader starts where the shopper now is.
  useEffect(() => {
    if (moved.current) document.getElementById(stage === "pay" ? "step-3" : "step-2")?.focus();
  }, [stage]);

  const goOn = () => {
    if (!ready) return say("Please choose a delivery address.");
    say("");
    moved.current = true;
    pushed.current = true;
    // A second tap before the page moved, or a Forward that stayed on Address, never stacks a second Pay entry.
    if (window.location.hash === "#pay") history.replaceState(history.state, "", "#pay");
    else history.pushState(history.state, "", "#pay");
    setStage("pay");
  };
  const goBack = () => {
    if (busy) return;
    moved.current = true;
    // Back through the browser when Continue added the Pay entry, so Back and Change never disagree.
    if (pushed.current) return history.back();
    setStage("address");
  };

  return { showAddress: !stepped || stage === "address", showPay: !stepped || stage === "pay", stage, goOn, goBack };
}
