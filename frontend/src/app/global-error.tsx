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
          className="tracking-label min-h-12 border border-foreground px-8 text-xs uppercase"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
