"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { OUTLINE_BUTTON } from "./solid-button";

/** Copies this page's address, to open it in another browser. It says so for a moment once it is copied. */
export function CopyAddress({ className = OUTLINE_BUTTON }: { className?: string }) {
  const [copied, setCopied] = useState(false);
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
    <button type="button" onClick={copy} className={className} aria-live="polite">
      {copied ? <Check aria-hidden className="size-4" strokeWidth={1.5} /> : <Copy aria-hidden className="size-4" strokeWidth={1.5} />}
      {copied ? "Link copied" : "Copy link"}
    </button>
  );
}
