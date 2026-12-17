"use client";

import "./globals.css";

/** Last resort when the root layout itself fails. Kept dependency free. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-IN">
      <body className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
        <span aria-hidden className="size-2 rotate-45 bg-ink" />
        <h1 className="font-display text-3xl text-ink">Something went wrong.</h1>
        <p className="max-w-sm text-muted-foreground">Please try again in a moment.</p>
        <button
          type="button"
          onClick={() => retry()}
          className="tracking-label inline-flex min-h-12 items-center gap-2 border border-foreground px-8 text-xs uppercase"
        >
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="size-4">
            <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
          Try again
        </button>
      </body>
    </html>
  );
}
