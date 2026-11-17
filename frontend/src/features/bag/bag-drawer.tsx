"use client";

import { Minus, Plus, ShoppingBag } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { type BagLine, isOut } from "@/lib/api/bag";
import { formatDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { useBag, useBagActions, useBagUi } from "./bag-provider";

const ICON_BUTTON = "relative inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";
const WIDE = "(min-width: 768px)";

/** Whether the screen is tablet width or wider, so the bag slides in from the side there and up from the bottom on a phone. */
function useWide(): boolean {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

/**
 * The bag in the top bar: shown once the bag has something in it, with the number of pieces. It only opens the bag;
 * the drawer itself is drawn once for the page (BagDrawer), because the header draws its buttons twice (phone and
 * computer layouts, one hidden).
 */
export function BagButton() {
  const { data } = useBag();
  const { setOpen } = useBagUi();
  const count = data?.count ?? 0;
  if (count === 0 && (data?.lines.length ?? 0) === 0) return null;
  return (
    <button type="button" aria-label={`Bag, ${count} ${count === 1 ? "piece" : "pieces"}`} className={ICON_BUTTON} onClick={() => setOpen(true)}>
      <ShoppingBag aria-hidden className="size-5" strokeWidth={1.5} />
      {count > 0 ? (
        <span aria-hidden className="absolute top-1.5 right-1 grid min-w-4 place-items-center rounded-full bg-ink px-1 text-[0.6rem] leading-4 text-background tabular-nums">
          {count}
        </span>
      ) : null}
    </button>
  );
}

/** The bag drawer, once per page: from the right on a computer, up from the bottom on a phone. */
export function BagDrawer() {
  const { open, setOpen } = useBagUi();
  const wide = useWide();
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side={wide ? "right" : "bottom"} className={cn("gap-0 p-0", wide ? "w-full sm:max-w-md" : "max-h-[85dvh]")}>
        <BagPanel />
      </SheetContent>
    </Sheet>
  );
}

/** How fresh the bag must be when it opens: just added is fine, anything older is read again. */
const OPEN_FRESH_FOR = 5_000;

function BagPanel() {
  const { data } = useBag(OPEN_FRESH_FOR);
  const { problem } = useBagUi();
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
      {lines.length === 0 ? (
        <p className="px-6 py-10 text-base text-muted-foreground">Your bag is empty.</p>
      ) : (
        <ul className="min-h-0 flex-1 list-none divide-y divide-border overflow-y-auto px-6">
          {lines.map((l) => (
            <BagRow key={l.id} line={l} />
          ))}
        </ul>
      )}
      {lines.length > 0 ? (
        <div className="border-t border-border px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <p className="flex items-baseline justify-between text-base text-foreground">
            <span className="tracking-label text-[0.7rem] uppercase text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{formatPrice(data?.subtotal_paise ?? 0)}</span>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Checkout opens with the first batch. Your bag is kept on this device for 30 days.</p>
        </div>
      ) : null}
    </div>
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

function BagRow({ line: l }: { line: BagLine }) {
  const { setQuantity, remove } = useBagActions();
  const gone = isOut(l);
  const note = noteWords(l);
  const src = thumbnail(l);
  const details = [l.size, l.colour].filter(Boolean).join(", ");
  return (
    <li className={cn("flex gap-4 py-5", gone && "opacity-60")}>
      <Link href={`/products/${l.slug}`} className="relative aspect-[4/5] w-20 flex-none overflow-hidden rounded-sm bg-muted">
        {src ? <Image src={src} alt={l.image?.alt ?? l.name} fill unoptimized sizes="80px" className="object-cover" /> : null}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <Link href={`/products/${l.slug}`} className="truncate font-luxe text-lg text-ink">
            {l.name}
          </Link>
          <span className="text-sm tabular-nums text-foreground">{formatPrice(l.price_paise * Math.max(1, l.quantity))}</span>
        </div>
        {details ? <p className="text-sm text-muted-foreground">{details}</p> : null}
        {l.batch && !gone ? (
          <p className="text-sm text-muted-foreground">
            {l.batch.label}, dispatched by {formatDay(l.batch.dispatch_by)}
          </p>
        ) : null}
        {note ? <p className="text-sm text-foreground">{note}</p> : null}
        <div className="mt-2 flex items-center justify-between">
          {gone ? (
            <span />
          ) : (
            <div className="flex items-center rounded-sm border border-border">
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
            className="tracking-label inline-flex min-h-11 items-center text-[0.7rem] uppercase text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}
