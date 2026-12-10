"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { LinePrice, SavingFigure, SavingRows } from "@/components/shared/line-price";
import { Ornament } from "@/components/shared/ornament";
import { ProductImage } from "@/components/shared/product-image";
import type { PlanLine, Summary } from "@/lib/api/checkout";
import { formatPrice } from "@/lib/format/price";

import { CodeBox } from "../bag/code-box";

type Plan = Summary["plan"];

/** One piece's photo: the product's first photo, or the house mark while it has none. */
function PiecePhoto({ line, small = false }: { line: PlanLine; small?: boolean }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden bg-surface-strong ${small ? "h-10 w-8 v2:rounded-[0.375rem]" : "h-[105px] w-[84px] v2:rounded-inner"}`}>
      {line.image ? (
        // The name beside it already says what the piece is, so the photo is not read out a second time.
        <ProductImage image={{ ...line.image, alt: "" }} sizes={small ? "32px" : "84px"} className="size-full object-cover" />
      ) : (
        <span aria-hidden className="flex size-full items-center justify-center">
          {small ? <span className="size-1.5 rotate-45 bg-ink" /> : <Ornament className="scale-50" />}
        </span>
      )}
    </span>
  );
}

function pieces(n: number): string {
  return n === 1 ? "1 piece" : `${n} pieces`;
}

/** The code box at checkout: the plan says which code applies, or which kept code gives nothing and why. */
export function PlanCode({ plan, onCode, className }: { plan: Plan; onCode: () => void; className?: string }) {
  return <CodeBox code={plan.code} tried={plan.code_tried} problem={plan.code_problem} onChanged={onCode} className={className} />;
}

/**
 * The order beside the steps: each piece with its photo, name (a link back to it), size, colour and promise, then
 * the code box (onCode reads the order again after a code change; the phone bar shows the box itself), the subtotal,
 * a code's saving, free delivery and the total, and the closing line from Mission Control.
 */
export function OrderCard({ plan, closing, headingId, onCode }: { plan: Plan; closing: string; headingId: string; onCode?: () => void }) {
  return (
    <div className="flex flex-col bg-surface px-5 py-7 sm:px-8 sm:py-9 v2:rounded-card">
      <h2 id={headingId} className="tracking-label flex items-center gap-3 text-xs uppercase text-muted-foreground">
        <span aria-hidden className="h-px w-7 bg-ink" />
        Your order
      </h2>
      <ul className="mt-2 flex list-none flex-col divide-y divide-border">
        {plan.lines.map((l, i) => (
          <li key={`${l.slug}-${l.size}-${l.colour}-${i}`} className="grid grid-cols-[84px_minmax(0,1fr)_auto] gap-4 py-5">
            <PiecePhoto line={l} />
            <div className="min-w-0">
              {l.slug ? (
                <Link href={`/products/${l.slug}`} className="font-display text-lg leading-snug text-pretty text-foreground underline-offset-4 hover:underline">
                  {l.name}
                </Link>
              ) : (
                <p className="font-display text-lg leading-snug text-pretty text-foreground">{l.name}</p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">{[l.size, l.colour, l.quantity > 1 ? pieces(l.quantity) : ""].filter(Boolean).join(" · ")}</p>
              {l.promise ? (
                <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-foreground">
                  <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rotate-45 bg-ink" />
                  {l.promise}
                </p>
              ) : null}
            </div>
            <LinePrice total={l.total_paise} saving={l.discount_paise} still={plan.lines.length >= 10} className="text-sm text-foreground" />
          </li>
        ))}
      </ul>
      {plan.left_out > 0 ? (
        <p className="border-t border-border pt-4 text-sm text-pretty text-muted-foreground">
          {plan.left_out === 1 ? "One piece in your bag can no longer be ordered, so it is left out." : `${plan.left_out} pieces in your bag can no longer be ordered, so they are left out.`}
        </p>
      ) : null}
      {onCode ? <PlanCode plan={plan} onCode={onCode} className="border-t border-border pt-4 pb-4" /> : null}
      <div className="flex flex-col gap-2 border-t border-border pt-5 text-sm text-muted-foreground">
        <p className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums text-foreground">{formatPrice(plan.subtotal_paise)}</span>
        </p>
        <SavingRows shown={plan.code !== "" && plan.discount_paise > 0}>
          <p className="flex justify-between">
            <span>Code {plan.code}</span>
            <span className="text-foreground">
              <SavingFigure paise={plan.discount_paise} />
            </span>
          </p>
        </SavingRows>
        <p className="flex justify-between">
          <span>Delivery</span>
          <span className="text-foreground">Complimentary</span>
        </p>
      </div>
      <p className="mt-4 flex items-baseline justify-between border-t border-ink pt-4 text-foreground">
        <span>Total</span>
        <span className="font-display text-3xl tabular-nums">{formatPrice(plan.total_paise)}</span>
      </p>
      <p className="mt-7 text-center font-display text-sm text-pretty italic text-muted-foreground">{closing}</p>
    </div>
  );
}

/**
 * How the total is made, for the bar at the foot of a phone (owner, 10 Dec 2026): each piece and its price (the first
 * two, then the rest together), a code's saving and delivery, so the total under it is never a bare number.
 */
export function PlanSum({ plan }: { plan: Plan }) {
  const rest = plan.lines.slice(2);
  const more = rest.reduce((n, l) => n + l.quantity, 0);
  return (
    <div className="mb-1.5 flex flex-col gap-1 text-xs text-muted-foreground">
      {plan.lines.slice(0, 2).map((l, i) => (
        <p key={`${l.slug}-${l.size}-${l.colour}-${i}`} className="flex justify-between gap-4">
          <span className="min-w-0 truncate">
            {/* The size tells two sizes of one piece apart. */}
            {[l.name, l.size].filter(Boolean).join(", ")}
            {l.quantity > 1 ? ` × ${l.quantity}` : ""}
          </span>
          <span className="tabular-nums text-foreground">{formatPrice(l.total_paise)}</span>
        </p>
      ))}
      {more > 0 ? (
        <p className="flex justify-between gap-4">
          <span>{more === 1 ? "1 more piece" : `${more} more pieces`}</span>
          <span className="tabular-nums text-foreground">{formatPrice(rest.reduce((n, l) => n + l.total_paise, 0))}</span>
        </p>
      ) : null}
      {plan.code !== "" && plan.discount_paise > 0 ? (
        <p className="flex justify-between gap-4">
          <span>Code {plan.code}</span>
          <span className="text-foreground">
            <SavingFigure paise={plan.discount_paise} />
          </span>
        </p>
      ) : null}
      <p className="flex justify-between gap-4">
        <span>Delivery</span>
        <span className="text-foreground">Complimentary</span>
      </p>
    </div>
  );
}

/**
 * On a phone: a slim bar with small photos, the piece count and the total, that opens the full order; the code box
 * sits under it, in sight without opening anything.
 */
export function OrderBar({ plan, closing, onCode }: { plan: Plan; closing: string; onCode: () => void }) {
  const [open, setOpen] = useState(false);
  const count = plan.lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="order-phone"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 w-full items-center justify-between gap-4 border-y border-border bg-surface px-4 py-2.5 text-left text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring v2:rounded-card v2:border-y-0 v2:bg-card v2:px-5"
      >
        <span className="flex gap-1.5">
          {plan.lines.slice(0, 3).map((l, i) => (
            <PiecePhoto key={`${l.slug}-${i}`} line={l} small />
          ))}
        </span>
        <span className="flex items-center gap-3">
          <span className="text-muted-foreground">{pieces(count)}</span>
          <span className="font-medium tabular-nums">{formatPrice(plan.total_paise)}</span>
          <ChevronDown aria-hidden strokeWidth={1.5} className={`size-4 transition-transform duration-(--duration-base) ${open ? "rotate-180" : ""}`} />
          <span className="sr-only">{open ? "Hide your order" : "Show your order"}</span>
        </span>
      </button>
      <PlanCode plan={plan} onCode={onCode} className="border-b border-border px-4 py-2 v2:border-b-0 v2:px-5" />
      {open ? (
        <div id="order-phone" className="v2:mt-2">
          <OrderCard plan={plan} closing={closing} headingId="order-phone-title" />
        </div>
      ) : null}
    </div>
  );
}
