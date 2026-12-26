import Link from "next/link";

import { TippedHat } from "@/components/brand/tipped-hat";
import { V2_OUTLINE, V2_TITLE } from "@/components/shared/solid-button";
import { ButtonIcon } from "@/components/shared/button-icon";

/** The page not found message: the hat knocked over, one line, and the way home. It sits inside the store frame's main area. */
export function NotFoundBody() {
  return (
    <section data-no-app-card className="container-page flex flex-1 flex-col items-center justify-center py-20 text-center md:py-28">
      <TippedHat />
      <h1 className={`mt-14 max-w-xl font-display text-[clamp(2rem,6vw,3.5rem)] leading-tight text-balance text-ink ${V2_TITLE}`}>
        This page is not here.
      </h1>
      <Link
        href="/"
        className={`tracking-label mt-10 inline-flex min-h-12 items-center gap-2 border border-foreground px-8 text-xs uppercase text-foreground transition-[color,background-color,scale] duration-(--duration-base) hover:bg-foreground hover:text-background active:scale-[0.98] ${V2_OUTLINE}`}
      >
        <ButtonIcon label="Back to the home page" />
        Back to the home page
      </Link>
    </section>
  );
}
