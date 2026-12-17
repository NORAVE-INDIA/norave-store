import Link from "next/link";

import { OUTLINE_BUTTON, SOLID_BUTTON, STATE_LABEL } from "@/components/shared/solid-button";
import { type OrderLine, orderStep, orderState, orderTotalWords } from "@/lib/api/checkout";
import { cn } from "@/lib/utils";

import { OrderSteps, PiecePhoto } from "./order-steps";
import { journeyHeadline, piecesText, stepTimes } from "./order-words";
import { ButtonIcon } from "@/components/shared/button-icon";

/**
 * An order on its journey (S10a1-2): from paying until a day after it is delivered, it leads Your orders as a large
 * panel with its first photo, where it is in plain words, the four steps and a way to follow it.
 */
export function JourneyCard({ order: o, now, lead = false }: { order: OrderLine; now: number; lead?: boolean }) {
  const step = orderStep(o.status, o.refund);
  const first = o.items[0];
  const shipped = o.status === "shipped";
  return (
    <article className="grid gap-6 bg-muted p-5 v2:rounded-card v2:bg-card sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-8 sm:p-8 md:grid-cols-[12rem_minmax(0,1fr)]">
      <Link href={`/orders/${o.number}`} tabIndex={-1} aria-hidden className="w-32 sm:w-full">
        <PiecePhoto image={first?.image ?? null} name={first?.name ?? o.number} priority={lead} sizes="(min-width: 768px) 192px, (min-width: 640px) 160px, 128px" />
      </Link>
      <div className="flex min-w-0 flex-col">
        <p className={STATE_LABEL}>
          {orderState(o.status, o.refund, o.cancel_requested_at !== null)} · {o.number}
        </p>
        <h2 className="mt-2 font-luxe text-3xl text-balance text-ink md:text-4xl">{journeyHeadline(o, now)}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {piecesText(o)} · <span className="tabular-nums">{orderTotalWords(o)}</span>
          {o.test ? " · Test order" : ""}
        </p>
        <OrderSteps step={step} times={stepTimes(o)} className="mt-6" />
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link href={`/orders/${o.number}`} className={cn(shipped ? SOLID_BUTTON : OUTLINE_BUTTON, "sm:w-auto")}>
            <ButtonIcon label={shipped ? "Track your order" : "See your order"} />
            {shipped ? "Track your order" : "See your order"}
          </Link>
        </div>
      </div>
    </article>
  );
}
