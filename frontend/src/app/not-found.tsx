import type { Metadata } from "next";
import Link from "next/link";

import { Ornament } from "@/components/shared/ornament";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false }, openGraph: null, twitter: null };

export default function NotFound() {
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-24 text-center">
      <p className="tracking-label mb-6 text-[0.7rem] uppercase text-muted-foreground">Page not found</p>
      <h1 className="max-w-xl font-display text-[clamp(2rem,6vw,3.5rem)] leading-tight text-balance text-ink">
        This page is not here.
      </h1>
      <Ornament className="my-8" />
      <p className="max-w-md text-base text-pretty text-muted-foreground">
        It may have moved, or the link may be wrong.
      </p>
      <Link
        href="/"
        className="tracking-label mt-10 inline-flex min-h-12 items-center border border-foreground px-8 text-xs uppercase text-foreground transition-colors duration-(--duration-base) hover:bg-foreground hover:text-background"
      >
        Back to the home page
      </Link>
    </section>
  );
}
