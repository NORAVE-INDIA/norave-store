import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { RetryButton } from "@/components/layout/retry-button";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderLive } from "@/features/checkout/order-live";
import { OrderReceipt } from "@/features/checkout/order-receipt";
import { OrderView } from "@/features/checkout/order-view";
import { CheckoutSkeleton } from "@/features/checkout/skeletons";
import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { ORDER_NUMBER, orderPageSchema } from "@/lib/api/checkout";
import { loadSite } from "@/lib/api/site";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * One of the shopper's own orders, and the Order confirmed page right after paying (?placed=1). Only its owner sees
 * it signed in; anyone else gets Track your order, which leaves the address out.
 */
type Props = { params: Promise<{ number: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function OrderRoute(props: Props) {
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
      <OrderBody {...props} />
    </Suspense>
  );
}

/** The order, read fresh for the signed in owner. */
async function OrderBody({ params, searchParams }: Props) {
  const { number: raw } = await params;
  const number = decodeURIComponent(raw).toUpperCase();
  if (!ORDER_NUMBER.test(number)) notFound();
  const here = `/orders/${number}`;
  if (!(await hasSessionCookie())) redirect(`/sign-in?next=${encodeURIComponent(here)}`);
  const query = await searchParams;
  const placed = query.placed === "1";
  // Download invoice came back here: the invoice could not be given just now.
  const invoiceFailed = query.invoice === "0";
  const res = await callAccount("GET", `/v1/orders/${number}`);
  if (!res.ok) {
    if (res.status === 401) redirect(`/auth/ended?next=${encodeURIComponent(here)}`);
    if (res.status === 404) notFound();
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
  const o = order.data;
  const confirmed = placed && !o.refund;
  // The brand's name for Order confirmed's receipt, and the contact email for Help with this order, from Mission Control.
  const site = await loadSite();
  const brand = confirmed && site.state === "ready" ? site.site.brand.name.trim() : "";
  const helpEmail = site.state === "ready" ? (site.site.contact.email ?? "") : "";
  const tagline = site.state === "ready" ? site.site.brand.tagline : "";

  return (
    <section className="container-page flex-1 py-16 md:py-24">
      {/* Live updates (S12g-2b): the page reads itself again the moment the order changes. */}
      <OrderLive number={o.number} />
      <div className="flex flex-col gap-3">
        <p className="tracking-label text-xs uppercase text-muted-foreground">Order {o.number}</p>
        <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">{confirmed ? "Order confirmed" : "Your order"}</h1>
        {confirmed ? <p className="max-w-xl text-pretty text-muted-foreground">Thank you. We have sent the details to your email.</p> : null}
        {placed && o.refund ? (
          <p role="status" className="max-w-xl border-l-2 border-foreground py-1 pl-4 text-pretty text-foreground">
            The pieces were taken by someone else while you paid, so we could not fill this order. Your money is being sent back in full.
          </p>
        ) : null}
        {invoiceFailed ? (
          <p role="status" className="max-w-xl border-l-2 border-foreground py-1 pl-4 text-pretty text-foreground">
            Your invoice could not be downloaded just now. Please try again in a moment.
          </p>
        ) : null}
      </div>
      {confirmed && brand ? (
        <div className="mx-auto mt-8 w-full max-w-md md:mt-10">
          <OrderReceipt order={o} brand={brand} tagline={tagline} />
          <div className="mt-8 flex flex-wrap justify-center gap-x-8 gap-y-2">
            <Link href="/account/orders" className={TEXT_BUTTON}>
              All your orders
            </Link>
            <Link href="/" className={TEXT_BUTTON}>
              Keep shopping
            </Link>
          </div>
        </div>
      ) : null}
      <div className="mt-10 md:mt-14">
        <OrderView order={o} helpEmail={helpEmail} />
      </div>
      {/* Order confirmed already has these under the receipt. */}
      {confirmed && brand ? null : (
        <div className="mt-12 flex flex-wrap gap-x-8">
          <Link href="/account/orders" className={TEXT_BUTTON}>
            All your orders
          </Link>
          <Link href="/" className={TEXT_BUTTON}>
            Keep shopping
          </Link>
        </div>
      )}
    </section>
  );
}
