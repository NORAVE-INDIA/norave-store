import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { RetryButton } from "@/components/layout/retry-button";
import { PART_LABEL, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderLive } from "@/features/checkout/order-live";
import { OrderView } from "@/features/checkout/order-view";
import { CheckoutSkeleton } from "@/features/checkout/skeletons";
import { callAccount } from "@/lib/account-server";
import { ORDER_NUMBER, orderPageSchema } from "@/lib/api/checkout";
import { ButtonIcon } from "@/components/shared/button-icon";

export const metadata: Metadata = { title: "Track your order", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * The page the On its way email opens (tracking step T3): the order's progress from the link's own key, without
 * signing in. Like Track your order it never shows the address; its owner sees everything signed in.
 */
type Props = { params: Promise<{ number: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const KEY = /^[A-Za-z0-9_-]{32,64}$/;

export default function TrackedOrderRoute(props: Props) {
  return (
    <Suspense
      fallback={
        <section className="container-page flex-1 py-16 md:py-24">
          <Skeleton className="h-3 w-32 rounded-sm" />
          <Skeleton className="mt-4 h-10 w-64 max-w-full rounded-sm" />
          <div className="mt-10 md:mt-14">
            <CheckoutSkeleton rows={2} />
          </div>
        </section>
      }
    >
      <TrackedOrder {...props} />
    </Suspense>
  );
}

async function TrackedOrder({ params, searchParams }: Props) {
  // Every visit reads the parcel fresh, so the page is never built ahead of time.
  await connection();
  const number = decodeURIComponent((await params).number).toUpperCase();
  const k = (await searchParams).k;
  const key = typeof k === "string" ? k : "";
  if (!ORDER_NUMBER.test(number)) notFound();
  const res = KEY.test(key) ? await callAccount("GET", `/v1/orders/track/${number}?k=${encodeURIComponent(key)}`) : null;
  if (!res || (!res.ok && res.status === 404)) {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-balance text-ink">This link does not open an order.</h1>
        <p className="max-w-md text-pretty text-muted-foreground">Track it with the order number and the email you paid with instead.</p>
        <Link href="/track" className={TEXT_BUTTON}>
          <ButtonIcon label="Track your order" />
          Track your order
        </Link>
      </section>
    );
  }
  if (!res.ok) {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-balance text-ink">Your order could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  const order = orderPageSchema.safeParse(res.body);
  if (!order.success) notFound();
  return (
    <section className="container-page flex-1 py-16 md:py-24">
      {/* Live updates (Phase 1): the page moves by itself, joined with the link's own key. */}
      <OrderLive number={order.data.number} trackKey={key} />
      <div className="flex flex-col gap-3">
        <p className={PART_LABEL}>Order {order.data.number}</p>
        <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">Your order</h1>
      </div>
      <div className="mt-10 md:mt-14">
        <OrderView order={order.data} />
      </div>
      <div className="mt-12 flex flex-wrap gap-x-8">
        <Link href={`/orders/${order.data.number}`} className={TEXT_BUTTON}>
          <ButtonIcon label="See it in your account" />
          See it in your account
        </Link>
        <Link href="/" className={TEXT_BUTTON}>
          <ButtonIcon label="Keep shopping" />
          Keep shopping
        </Link>
      </div>
    </section>
  );
}
