"use client";

import { useEffect, useState } from "react";

import type { DocHeading } from "@/lib/document";
import { cn } from "@/lib/utils";

/**
 * The contents of a long reading page: one link per `##` part. Beside the text on a computer it stays in view and
 * marks the part being read; on a phone it is a short list above the text. Plain links, so the browser's own jump,
 * back button and reduced motion all work as usual.
 */
export function DocumentContents({ headings, className }: { headings: DocHeading[]; className?: string }) {
  const parts = headings.filter((h) => h.level === 2);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const targets = parts.map((p) => document.getElementById(p.id)).filter((el): el is HTMLElement => el !== null);
    if (targets.length === 0 || typeof IntersectionObserver === "undefined") return;
    const showing = new Set<string>();
    // A part counts as being read from when its heading passes under the header until the next heading arrives.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) showing.add(e.target.id);
          else showing.delete(e.target.id);
        }
        const first = targets.find((t) => showing.has(t.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-112px 0px -60% 0px" },
    );
    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
    // The headings only change when the page's words do, and then the whole list is new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts.map((p) => p.id).join(" ")]);

  if (parts.length < 2) return null;
  return (
    <nav aria-label="On this page" className={className}>
      <p className="rule-label tracking-label text-[0.7rem] uppercase text-muted-foreground">On this page</p>
      <ol className="mt-4 grid gap-0.5 border-s border-border sm:max-lg:grid-cols-2 sm:max-lg:gap-x-8 sm:max-lg:border-s-0">
        {parts.map((p, i) => {
          const on = p.id === active;
          return (
            <li key={p.id} className="min-w-0">
              <a
                href={`#${p.id}`}
                aria-current={on ? "location" : undefined}
                className={cn(
                  "-ms-px flex min-h-11 items-center border-s py-1.5 ps-4 text-sm leading-snug text-pretty transition-[color,border-color] duration-(--duration-base) lg:min-h-0",
                  "sm:max-lg:ms-0 sm:max-lg:border-s-0 sm:max-lg:ps-0",
                  on ? "border-ink text-ink" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <span aria-hidden className="doc-num">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {p.text}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
