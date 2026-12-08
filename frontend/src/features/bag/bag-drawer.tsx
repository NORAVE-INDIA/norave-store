"use client";

import { Minus, Plus, ShoppingBag } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { LinePrice, SavingFigure, SavingRows } from "@/components/shared/line-price";
import { SOLID_BUTTON, V2_LABEL } from "@/components/shared/solid-button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { type Bag, type BagLine, EMPTY_BAG, isOut } from "@/lib/api/bag";
import { formatDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { useSignedIn } from "../account/use-signed-in";
import { MERGE_FULL, MERGE_FULL_NOTE, useBag, useBagActions, useBagUi } from "./bag-provider";
import { CodeBox } from "./code-box";

const ICON_BUTTON = "relative inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The bag in the top bar: shown once the bag has something in it, with the number of pieces. It only opens the bag;
 * the drawer itself is drawn once for the page (BagDrawer), because the header draws its buttons twice (phone and
 * computer layouts, one hidden).
 */
export function BagButton({ className }: { className?: string }) {
  const { data } = useBag();
  const { setOpen } = useBagUi();
  const count = data?.count ?? 0;
  if (count === 0 && (data?.lines.length ?? 0) === 0) return null;
  return (
    <button type="button" aria-label={`Bag, ${count} ${count === 1 ? "piece" : "pieces"}`} className={cn(ICON_BUTTON, className)} onClick={() => setOpen(true)}>
      <ShoppingBag aria-hidden className="size-5" strokeWidth={1.5} />
      {count > 0 ? (
        <span aria-hidden className="absolute top-1.5 right-1 grid min-w-4 place-items-center rounded-full bg-ink px-1 text-[0.6rem] leading-4 text-background tabular-nums">
          {count}
        </span>
      ) : null}
    </button>
  );
}

/**
 * The bag drawer, once per page: from the right on a computer, up from the bottom on a phone. signInOn: sign in is
 * set up, so a guest can be told once that signing in keeps the bag on every device.
 */
export function BagDrawer({ signInOn = false }: { signInOn?: boolean }) {
  const { open, setOpen, returnFocusRef } = useBagUi();
  const wide = useWide();
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        finalFocus={returnFocusRef}
        side={wide ? "right" : "bottom"}
        // In the new store: a card in the card colour, its inner edge rounded (Phase 19c).
        className={cn("gap-0 p-0 v2:border-0 v2:bg-card", wide ? "w-full sm:max-w-md v2:rounded-l-card" : "max-h-[85dvh] v2:rounded-t-card")}
      >
        <BagPanel signInOn={signInOn} />
      </SheetContent>
    </Sheet>
  );
}

/** How fresh the bag must be when it opens: just added is fine, anything older is read again. */
const OPEN_FRESH_FOR = 5_000;

function BagPanel({ signInOn }: { signInOn: boolean }) {
  const { data, isPending } = useBag(OPEN_FRESH_FOR);
  const { problem, setOpen } = useBagUi();
  const signedIn = useSignedIn();
  const lines = data?.lines ?? [];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 pt-6 pb-5">
        <SheetTitle className="font-luxe text-3xl font-light text-ink">Your bag</SheetTitle>
      </div>
      {problem ? (
        <p role="alert" className="border-b border-border px-6 py-3 text-sm text-foreground">
          {problem}
        </p>
      ) : null}
      <MergeNote />
      {isPending ? (
        <BagSkeleton />
      ) : lines.length === 0 ? (
        <p className="px-6 py-10 text-base text-muted-foreground">Your bag is empty.</p>
      ) : (
        <ul className="min-h-0 flex-1 list-none divide-y divide-border overflow-y-auto px-6">
          {lines.map((l) => (
            <BagRow key={l.id} line={l} still={lines.length >= 10} />
          ))}
        </ul>
      )}
      {lines.length > 0 ? (
        <div className="border-t border-border px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <BagTotals bag={data ?? EMPTY_BAG} />
          <Link href="/checkout" onClick={() => setOpen(false)} className={`${SOLID_BUTTON} mt-5`}>
            Checkout
          </Link>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {signedIn
              ? "Your bag is kept with your account for 30 days, on every device you sign in on."
              : "Checkout asks you to sign in, so your order and its updates reach you. Your bag is kept on this device for 30 days."}
          </p>
          {signInOn && !signedIn ? <KeepEverywhere /> : null}
        </div>
      ) : null}
    </div>
  );
}

const TOTAL_LABEL = `tracking-label text-[0.7rem] uppercase text-muted-foreground ${V2_LABEL}`;

/**
 * The bag's sums: the code box, then the subtotal; with a code, its saving and the total after it, so the figures add
 * up as checkout will take them.
 */
function BagTotals({ bag }: { bag: Bag }) {
  const saving = bag.code ? bag.discount_paise : 0;
  const path = usePathname();
  const router = useRouter();
  // Over checkout, a code changed in the bag reads the order again, so Pay never shows the old total.
  const onCode = path === "/checkout" ? () => router.refresh() : undefined;
  return (
    <div className="flex flex-col gap-2">
      <CodeBox code={bag.code} tried={bag.code_keep ? bag.code_tried : ""} problem={bag.code_keep ? bag.code_problem : ""} onChanged={onCode} className="mb-3" />
      <p className="flex items-baseline justify-between text-base text-foreground">
        <span className={TOTAL_LABEL}>Subtotal</span>
        <span className="tabular-nums">{formatPrice(bag.subtotal_paise)}</span>
      </p>
      <SavingRows shown={saving > 0} className="flex flex-col gap-2">
        <p className="flex items-baseline justify-between text-base text-foreground">
          <span className={TOTAL_LABEL}>Saving</span>
          <SavingFigure paise={saving} />
        </p>
        <p className="flex items-baseline justify-between border-t border-border pt-2 text-base text-foreground">
          <span className={TOTAL_LABEL}>Total</span>
          <span className="tabular-nums">{formatPrice(bag.total_paise)}</span>
        </p>
      </SavingRows>
    </div>
  );
}

/** The bag while it loads: three rows shaped like the real ones, never a spinner or "empty". */
export function BagSkeleton() {
  return (
    <ul aria-hidden className="list-none divide-y divide-border px-6">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex gap-4 py-5">
          <Skeleton className="aspect-[4/5] w-20 flex-none rounded-sm" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className={cn("h-4 rounded-sm", skeletonWidth(i * 2))} />
            <Skeleton className={cn("h-3 rounded-sm", skeletonWidth(i * 2 + 1))} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Said once after signing in joined this device's bag to the account's and some pieces did not fit (20 at most).
 * Read when the drawer opens and cleared at once, so it is shown for this opening only.
 */
function MergeNote() {
  const [show] = useState(() => {
    try {
      return window.localStorage.getItem(MERGE_FULL) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.removeItem(MERGE_FULL);
    } catch {
      // Nothing to clear when storage is refused.
    }
  }, []);
  if (!show) return null;
  return (
    <p role="status" className="border-b border-border px-6 py-3 text-sm text-foreground">
      {MERGE_FULL_NOTE}
    </p>
  );
}

const KEEP_SEEN = "nv-bag-keep-seen";

function seenBefore(): boolean {
  try {
    return window.localStorage.getItem(KEEP_SEEN) === "1";
  } catch {
    return false;
  }
}

/**
 * Said once, quietly, to a guest: signing in keeps the bag on every device. Once seen it never shows again on this
 * browser (never a wall, and never nagging).
 */
function KeepEverywhere() {
  const path = usePathname();
  // Read once when the drawer opens; the line stays for this opening even though it is marked seen at once.
  const [show] = useState(() => !seenBefore());
  useEffect(() => {
    try {
      window.localStorage.setItem(KEEP_SEEN, "1");
    } catch {
      // Private windows may refuse storage: the line may then show again, which is harmless.
    }
  }, []);
  if (!show) return null;
  return (
    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
      <Link href={`/sign-in?next=${encodeURIComponent(path || "/")}`} className="text-foreground underline underline-offset-4">
        Sign in
      </Link>{" "}
      to keep your bag on every device.
    </p>
  );
}

/** What changed on a line since it was added, in words. */
export function noteWords(l: BagLine): string | null {
  switch (l.note) {
    case "price_changed":
      return `The price changed from ${formatPrice(l.price_added_paise)} since you added it.`;
    case "lowered":
      return `Only ${l.quantity} left, so your bag holds ${l.quantity}.`;
    case "gone":
      return "No longer available.";
    case "batch_full":
      return `Every piece of ${l.batch?.label ?? "this batch"} is reserved.`;
    case "batch_closed":
      return "Reservations for this piece are closed for now.";
    default:
      return null;
  }
}

function thumbnail(l: BagLine): string | null {
  const sources = l.image?.sources ?? [];
  return (sources.find((s) => s.width >= 240) ?? sources[sources.length - 1])?.src ?? null;
}

/** One piece in the bag; still: a long bag shows a code's change on its lines at once (no motion on every line). */
function BagRow({ line: l, still }: { line: BagLine; still: boolean }) {
  const { setQuantity, remove } = useBagActions();
  const gone = isOut(l);
  const note = noteWords(l);
  const src = thumbnail(l);
  const details = [l.size, l.colour].filter(Boolean).join(", ");
  return (
    <li className={cn("flex gap-4 py-5", gone && "opacity-60")}>
      <Link href={`/products/${l.slug}`} className="relative aspect-[4/5] w-20 flex-none overflow-hidden rounded-sm bg-muted v2:rounded-inner">
        {src ? <Image src={src} alt={l.image?.alt ?? l.name} fill unoptimized sizes="80px" className="object-cover" /> : null}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <Link href={`/products/${l.slug}`} className="truncate font-luxe text-lg text-ink">
            {l.name}
          </Link>
          {gone ? null : <LinePrice total={l.price_paise * Math.max(1, l.quantity)} saving={l.discount_paise} still={still} className="text-sm text-foreground" />}
        </div>
        {details ? <p className="text-sm text-muted-foreground">{details}</p> : null}
        {l.batch && !gone ? (
          <p className="text-sm text-muted-foreground">
            {l.batch.dispatch_by ? `${l.batch.label}, dispatched by ${formatDay(l.batch.dispatch_by)}` : l.batch.label}
          </p>
        ) : null}
        {note ? <p className="text-sm text-foreground">{note}</p> : null}
        <div className="mt-2 flex items-center justify-between">
          {gone ? (
            <span />
          ) : (
            <div className="flex items-center rounded-sm border border-border v2:rounded-full">
              <button
                type="button"
                aria-label={`One less ${l.name}`}
                disabled={l.quantity <= 1}
                onClick={() => setQuantity.mutate({ line: l.id, quantity: l.quantity - 1 })}
                className="grid size-11 place-items-center text-foreground disabled:text-muted-foreground/40"
              >
                <Minus aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
              <span aria-live="polite" className="w-6 text-center text-sm tabular-nums">
                {l.quantity}
              </span>
              <button
                type="button"
                aria-label={`One more ${l.name}`}
                disabled={l.quantity >= l.max}
                onClick={() => setQuantity.mutate({ line: l.id, quantity: l.quantity + 1 })}
                className="grid size-11 place-items-center text-foreground disabled:text-muted-foreground/40"
              >
                <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => remove.mutate({ line: l.id })}
            className={`tracking-label inline-flex min-h-11 items-center text-[0.7rem] uppercase text-muted-foreground underline underline-offset-4 hover:text-foreground ${V2_LABEL}`}
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}
