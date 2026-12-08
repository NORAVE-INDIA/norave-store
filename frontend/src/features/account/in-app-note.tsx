"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { MarkdownLine } from "@/components/shared/markdown";
import { OUTLINE_BUTTON as OUTLINE } from "@/components/shared/solid-button";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { openInChromeHref } from "@/lib/in-app-browser";

const noChange = () => () => {};

/**
 * In place of the Google button inside an app's own browser (Instagram and the like), where Google refuses to sign
 * anyone in: how to open the page in a real browser, Copy link, and on Android a link that opens Chrome.
 */
export function InAppNote({ app, android }: { app: string | null; android: boolean }) {
  const [copied, setCopied] = useState(false);
  // The Open in Chrome link needs this page's address, which only the browser knows.
  const chrome = useSyncExternalStore(
    noChange,
    () => (android ? openInChromeHref(window.location.href) : null),
    () => null,
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    // In the new store the note sits inside the sign in card, so it is not a card of its own.
    <div className="flex w-full flex-col gap-4 border border-border p-6 text-left v2:border-0 v2:p-0">
      <p className="font-display text-xl text-ink v2:text-balance">{ACCOUNT_WORDS.inAppTitle}</p>
      <p className="text-sm text-pretty text-muted-foreground">
        <MarkdownLine text={ACCOUNT_WORDS.inAppLine.replace("{app}", app ?? "this app")} />
      </p>
      {chrome ? (
        <a href={chrome} className={OUTLINE}>
          Open in Chrome
        </a>
      ) : null}
      <button type="button" onClick={copy} className={OUTLINE} aria-live="polite">
        {copied ? <Check aria-hidden className="size-4" strokeWidth={1.5} /> : <Copy aria-hidden className="size-4" strokeWidth={1.5} />}
        {copied ? "Link copied" : "Copy link"}
      </button>
      {android ? null : <p className="text-xs text-muted-foreground">Then paste it into Safari or Chrome.</p>}
    </div>
  );
}
