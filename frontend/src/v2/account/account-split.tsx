import type { ReactNode } from "react";

import { MarkdownLine } from "@/components/shared/markdown";

/**
 * The new store's sign in and welcome (Phase 19g2), design 23's split: on a computer the title stands large on the
 * left with its line and foot under it, and the card with what to do sits beside it; on a phone they stack, title,
 * card, then the foot. One grid, so every piece is in the page once and read in that order. above sits over the title
 * (checkout's steps on the way to checkout, U1).
 */
export function AccountSplit({ title, line, children, foot, above }: { title: string; line: string; children: ReactNode; foot?: ReactNode; above?: ReactNode }) {
  return (
    <section className="container-page grid flex-1 content-start gap-8 pt-6 pb-14 md:pt-12 lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_auto] lg:content-center lg:gap-x-20 lg:gap-y-10 lg:py-24">
      <div className="flex max-w-xl flex-col gap-5 lg:self-end">
        {above ? <div className="mb-3">{above}</div> : null}
        <h1 className="font-luxe font-light text-[clamp(2.5rem,7vw,5rem)] leading-[0.98] tracking-[-0.02em] text-balance text-foreground">{title}</h1>
        <p className="max-w-md text-base text-pretty text-muted-foreground md:text-lg">
          <MarkdownLine text={line} />
        </p>
      </div>
      <div className="flex w-full flex-col gap-6 rounded-card bg-card p-6 sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">{children}</div>
      {foot ? <div className="max-w-md lg:col-start-1 lg:row-start-2 lg:self-start">{foot}</div> : null}
    </section>
  );
}
