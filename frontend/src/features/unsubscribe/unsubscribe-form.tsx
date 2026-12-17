"use client";

import { useEffect, useState } from "react";

import { SOLID_BUTTON } from "@/components/shared/solid-button";
import { ButtonIcon } from "@/components/shared/button-icon";

/**
 * The one button on the unsubscribe page: a plain form post (it works before this script loads). Once pressed it
 * waits, so a second tap sends nothing more; coming Back to the page from the browser's memory frees it again.
 */
export function UnsubscribeForm({ token, label }: { token: string; label: string }) {
  const [sending, setSending] = useState(false);
  useEffect(() => {
    const free = (e: PageTransitionEvent) => e.persisted && setSending(false);
    window.addEventListener("pageshow", free);
    return () => window.removeEventListener("pageshow", free);
  }, []);
  return (
    <form method="post" action={`/api/unsubscribe/${token}`} onSubmit={(e) => (sending ? e.preventDefault() : setSending(true))}>
      <button type="submit" aria-disabled={sending} className={`${SOLID_BUTTON} w-auto min-w-56 aria-disabled:opacity-60`}>
        <ButtonIcon label={label} />
        {label}
      </button>
    </form>
  );
}
