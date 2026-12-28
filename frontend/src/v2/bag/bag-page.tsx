"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { useSignedIn } from "@/features/account/use-signed-in";
import { BagNotRead, BagRow, BagTotals, KeepEverywhere, keptWords, MergeNote, piecesWord } from "@/features/bag/bag-drawer";
import { bagUnread, useBag, useBagUi } from "@/features/bag/bag-provider";
import { EMPTY_BAG } from "@/lib/api/bag";
import type { FrameWords } from "@/lib/frame-words";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

import { PromiseRow } from "../home/promise-row";
import { LABEL, PILL } from "../look";
import { PinnedAction } from "./pinned-action";
import { ButtonIcon } from "@/components/shared/button-icon";

/** Read again when the page opens: a bag left open in another tab may have changed. */
const FRESH_FOR = 5_000;

const TITLE = "font-luxe font-light text-[clamp(2rem,5vw,3.25rem)] leading-[1.02] text-foreground";

/**
 * The whole bag on its own page (Phase 19g1), in the new store only: the pieces, then a rounded card with the code,
 * the sums, Checkout and the promises; beside them on a computer, under them on a phone with Checkout held above the
 * dock. The same bag the sheet shows, read and changed the same way.
 */
export function V2BagPage({ frame, signInOn }: { frame: FrameWords; signInOn: boolean }) {
  const read = useBag(FRESH_FOR);
  // The bag is never read on the server, and the header's bag button may have read it before this page takes over in
  // the browser; until then the page draws what the server drew (the loading shape), so the two always match.
  const here = useHydrated();
  const data = here ? read.data : undefined;
  const isPending = !here || read.isPending;
  const { problem, open } = useBagUi();
  const signedIn = useSignedIn();
  const lines = data?.lines ?? [];
  const count = data?.count ?? 0;
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(lines.length);
  // A removed row takes the focused Remove button with it; keep a keyboard shopper on the page, not back at the top.
  // Never while the sheet is open over the page: focus belongs to the sheet then.
  useEffect(() => {
    if (!open && lines.length < shown.current && document.activeElement === document.body) title.current?.focus();
    shown.current = lines.length;
  }, [lines.length, open]);
  return (
    <section className="container-page pt-4 pb-10 md:pt-8 lg:pt-10">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 ref={title} tabIndex={-1} className={cn(TITLE, "outline-none")}>
          Your bag
        </h1>
        {count > 0 ? <span className={cn(LABEL, "text-muted-foreground tabular-nums")}>{piecesWord(count)}</span> : null}
      </header>
      {problem ? (
        <p role="alert" className="mt-4 text-sm text-foreground">
          {problem}
        </p>
      ) : null}
      {/* Never on the server: it reads this browser's storage, and the bag (never read on the server) is here first. */}
      {isPending ? null : <MergeNote className="mt-4" />}
      {here && bagUnread(read) ? (
        <BagNotRead onRetry={read.refetch} className="mt-8" />
      ) : isPending ? (
        <BagPageSkeleton />
      ) : lines.length === 0 ? (
        <EmptyBag signedIn={signedIn} signInOn={signInOn} />
      ) : (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-start lg:gap-14">
          <ul className="list-none divide-y divide-border border-y border-border">
            {lines.map((l) => (
              <BagRow key={l.id} line={l} still={lines.length >= 10} v2 />
            ))}
          </ul>
          <aside aria-label="Order summary" className="rounded-card bg-card p-6 under-header lg:sticky">
            <BagTotals bag={data ?? EMPTY_BAG} />
            <div className="mt-5">
              <PinnedAction>
                <Link href="/checkout" className={SOLID_BUTTON}>
                  <ButtonIcon label="Checkout" />
                  Checkout
                </Link>
              </PinnedAction>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{keptWords(signedIn)}</p>
            {signInOn && !signedIn ? <KeepEverywhere /> : null}
            <PromiseRow words={frame} sizes={lines.some((l) => l.other_sizes)} className="mt-5 flex list-none flex-col gap-3 border-t border-border pt-5 text-sm text-muted-foreground" />
          </aside>
        </div>
      )}
    </section>
  );
}

/** Nothing in the bag: said plainly, with the way to the shop, and to what the account holds: the saved pieces, or a bag kept on another device. */
function EmptyBag({ signedIn, signInOn }: { signedIn: boolean; signInOn: boolean }) {
  return (
    <div className="mt-8 flex flex-col items-start gap-5">
      <p className="text-lg text-muted-foreground">Your bag is empty.</p>
      <Link href="/shop" className={PILL}>
        Shop every piece
        <ArrowRight aria-hidden strokeWidth={1.5} className="size-4" />
      </Link>
      {signedIn ? (
        <Link href="/account#saved" className={TEXT_BUTTON}>
          <ButtonIcon label="Your saved pieces" />
          Your saved pieces
        </Link>
      ) : signInOn ? (
        <Link href="/sign-in?next=%2Fbag" className={TEXT_BUTTON}>
          <ButtonIcon label="Sign in to see your kept bag" />
          Sign in to see your kept bag
        </Link>
      ) : null}
    </div>
  );
}

/** The whole page while the server reads its words: the title over the same placeholder. */
export function V2BagLoading() {
  return (
    <section className="container-page pt-4 pb-10 md:pt-8 lg:pt-10">
      <h1 className={TITLE}>Your bag</h1>
      <BagPageSkeleton />
    </section>
  );
}

/** The bag page while it loads: rows shaped like the real ones beside the summary card. */
function BagPageSkeleton() {
  return (
    <div aria-hidden className="mt-6 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-14">
      <ul className="list-none divide-y divide-border border-y border-border">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex gap-4 py-5">
            <Skeleton className="aspect-[4/5] w-20 flex-none rounded-inner" />
            <div className="flex flex-1 flex-col gap-2 pt-1">
              <Skeleton className={cn("h-4", skeletonWidth(i * 2))} />
              <Skeleton className={cn("h-3", skeletonWidth(i * 2 + 1))} />
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 rounded-card bg-card p-6">
        <Skeleton className={cn("h-4", skeletonWidth(1))} />
        <Skeleton className={cn("h-4", skeletonWidth(3))} />
        <Skeleton className="mt-3 h-13 w-full rounded-full" />
      </div>
    </div>
  );
}
