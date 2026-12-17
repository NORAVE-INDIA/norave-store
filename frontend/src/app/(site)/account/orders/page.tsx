import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";

import { RetryButton } from "@/components/layout/retry-button";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { OrdersBrowser } from "@/features/orders/orders-browser";
import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { OrderLive } from "@/features/checkout/order-live";
import { onJourney, orderLineSchema } from "@/lib/api/checkout";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

/** At most this many open connections on Your orders: a shopper rarely has more orders on their way at once. */
const LIVE_ORDERS = 3;

export const metadata: Metadata = { title: "Your orders", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * Your orders (S10a1-2): every order of the signed in shopper, the ones on their way first as journeys, the rest as
 * a ledger. Read fresh on every visit and never kept by any cache.
 */
export default function OrdersPage() {
  return (
    <section className="container-page flex-1 py-16 md:py-24">
      <Link href="/account" className={TEXT_BUTTON}>
        <ButtonIcon label="Your account" />
        Your account
      </Link>
      <h1 className="mt-2 font-luxe text-4xl text-balance text-ink md:text-5xl">Your orders</h1>
      <div className="mt-10 md:mt-14">
        <Suspense fallback={<OrdersSkeleton />}>
          <OrdersBody />
        </Suspense>
      </div>
    </section>
  );
}

/** Your orders while it loads: the tabs, one journey panel and two ledger orders. */
function OrdersSkeleton() {
  return (
    <div aria-hidden className="flex flex-col">
      <div className="flex gap-7 border-b border-border pb-4">
        {["w-12", "w-32", "w-20"].map((w) => (
          <Skeleton key={w} className={cn("h-3 rounded-sm", w)} />
        ))}
      </div>
      <div className="mt-8 grid gap-6 bg-muted p-5 v2:rounded-card v2:bg-card sm:grid-cols-[10rem_minmax(0,1fr)] sm:p-8 md:grid-cols-[12rem_minmax(0,1fr)]">
        <Skeleton className="aspect-[4/5] w-32 rounded-sm sm:w-full v2:rounded-inner" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-3 w-40 rounded-sm" />
          <Skeleton className="h-9 w-72 max-w-full rounded-sm" />
          <Skeleton className="h-4 w-56 max-w-full rounded-sm" />
          <Skeleton className="mt-4 h-px w-full" />
        </div>
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="mt-8 flex flex-col gap-4 border-t border-border pt-8 v2:mt-4 v2:rounded-card v2:border-t-0 v2:bg-card v2:p-6">
          <Skeleton className={cn("h-3 rounded-sm", skeletonWidth(i * 2))} />
          <div className="flex gap-4">
            <Skeleton className="aspect-[4/5] w-20 rounded-sm v2:rounded-inner" />
            <div className="flex flex-1 flex-col gap-2 pt-1">
              <Skeleton className={cn("h-5 rounded-sm", skeletonWidth(i * 2 + 1))} />
              <Skeleton className="h-4 w-24 rounded-sm" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The shopper's orders and the moment they were read, which decides which orders are still on their journey. */
async function readOrders() {
  const res = await callAccount("GET", "/v1/orders");
  if (res.status === 401) redirect("/auth/ended?next=%2Faccount%2Forders");
  const parsed = res.ok ? z.object({ orders: z.array(orderLineSchema) }).safeParse(res.body) : null;
  // The moment is this request's, never one fixed while the page was prerendered.
  await connection();
  return { parsed, now: Date.now() };
}

async function OrdersBody() {
  if (!(await hasSessionCookie())) redirect("/sign-in?next=%2Faccount%2Forders");
  const { parsed, now } = await readOrders();
  if (!parsed?.success) {
    return (
      <div className="flex flex-col items-start gap-4 py-12">
        <p className="text-base text-foreground">Your orders could not load. Please try again in a moment.</p>
        <RetryButton />
      </div>
    );
  }
  // Live updates (Phase 1): each order still on its journey moves by itself; a few at most, the newest first.
  const moving = parsed.data.orders.filter((o) => onJourney(o, now)).slice(0, LIVE_ORDERS);
  return (
    <>
      {moving.map((o, i) => (
        <OrderLive key={o.number} number={o.number} openAfterMs={i * 400} />
      ))}
      <OrdersBrowser orders={parsed.data.orders} now={now} />
    </>
  );
}
