"use client";

import { useEffect } from "react";

import { sendAccount } from "@/features/account/send";

const EVERY_S = 30;

/**
 * On an open share link (Phase 17b): the viewer's checked email and today's date, faint in a corner of the screen and
 * never in the way of a tap; and time on the page noted every half minute while it is in view, for Mission Control.
 */
export function SharePresence({ shareKey, email, look }: { shareKey: string; email: string; look: string }) {
  useEffect(() => {
    const note = (seconds: number) => void sendAccount("POST", `/api/share/${shareKey}/seen`, { seconds, look });
    note(0);
    const t = setInterval(() => {
      if (document.visibilityState === "visible") note(EVERY_S);
    }, EVERY_S * 1000);
    return () => clearInterval(t);
  }, [shareKey, look]);

  if (!email) return null;
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return (
    <p
      aria-hidden
      // The page is drawn for each visit; around midnight the server and the phone may name different days.
      suppressHydrationWarning
      className="pointer-events-none fixed bottom-3 left-3 z-40 max-w-[70vw] truncate text-[0.6rem] tracking-label text-muted-foreground uppercase opacity-60 select-none"
    >
      {email} · {today}
    </p>
  );
}
