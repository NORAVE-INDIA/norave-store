"use client";

import Link from "next/link";

import { Ornament } from "@/components/shared/ornament";
import { V2_LABEL, V2_PILL, V2_TITLE } from "@/components/shared/solid-button";
import { ButtonIcon } from "@/components/shared/button-icon";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-24 text-center">
      <p className={`tracking-label mb-6 text-[0.7rem] uppercase text-muted-foreground ${V2_LABEL}`}>Something went wrong</p>
      <h1 className={`max-w-xl font-display text-[clamp(2rem,6vw,3.5rem)] leading-tight text-balance text-ink ${V2_TITLE}`}>
        This page did not load.
      </h1>
      <Ornament className="my-8" />
      <p className="max-w-md text-base text-pretty text-muted-foreground">Please try again. If it keeps happening, come back in a little while.</p>
      <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row">
        <button
          type="button"
          onClick={() => retry()}
          className={`tracking-label inline-flex min-h-12 items-center gap-2 border border-foreground bg-foreground px-8 text-xs uppercase text-background transition-[opacity,scale] duration-(--duration-base) hover:opacity-85 ${V2_PILL}`}
        >
          <ButtonIcon label="Try again" />
          Try again
        </button>
        <Link href="/" className={`tracking-label inline-flex min-h-12 items-center gap-2 px-6 text-xs uppercase text-foreground underline-offset-4 hover:underline ${V2_PILL}`}>
          <ButtonIcon label="Home page" />
          Home page
        </Link>
      </div>
      {/* The new store keeps to its brand fonts, so the reference is in the body face there. */}
      {digest ? <p className="mt-8 font-mono text-[0.7rem] text-muted-foreground v2:font-sans v2:tabular-nums">Reference {digest}</p> : null}
    </section>
  );
}
