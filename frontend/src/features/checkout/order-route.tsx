import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { RetryButton } from "@/components/layout/retry-button";
import { NOTE, PART_LABEL, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton } from "@/components/ui/skeleton";
import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { shopperSchema, sizesSchema } from "@/lib/api/account";
import { ORDER_NUMBER, orderPageSchema } from "@/lib/api/checkout";
import { loadSite } from "@/lib/api/site";

import { FinishProfile } from "./finish-profile";
import { OrderLive } from "./order-live";
import { OrderReceipt } from "./order-receipt";
import { OrderStatus, OrderView } from "./order-view";
import { CheckoutSkeleton } from "./skeletons";
import { ButtonIcon } from "@/components/shared/button-icon";

export type OrderRouteProps = { params: Promise<{ number: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type Props = OrderRouteProps & { v2?: boolean };

/**
 * One of the shopper's own orders, and the Order confirmed page right after paying (?placed=1). Only its owner sees
 * it signed in; anyone else gets Track your order, which leaves the address out. v2 is the new store (19h): a way back
 * to Your orders at the top, and the order view's extras.
 */
export function OrderRoute(props: Props) {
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
async function OrderBody({ params, searchParams, v2 = false }: Props) {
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
  const offerProfile = v2 && confirmed && (await profileEmpty());

  return (
    <section className="container-page flex-1 py-16 md:py-24 v2:pt-6 v2:md:pt-10">
      {/* Live updates (S12g-2b): the page reads itself again the moment the order changes. */}
      <OrderLive number={o.number} />
      {v2 ? (
        <Link href="/account/orders" className={`${TEXT_BUTTON} mb-4`}>
          <ButtonIcon label="All your orders" />
          All your orders
        </Link>
      ) : null}
      <div className="flex flex-col gap-3">
        <p className={PART_LABEL}>Order {o.number}</p>
        <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">{confirmed ? "Order confirmed" : "Your order"}</h1>
        {confirmed ? <p className="max-w-xl text-pretty text-muted-foreground">Thank you. Your confirmation is on its way to your inbox.</p> : null}
        {placed && o.refund ? (
          <p role="status" className={`max-w-xl text-pretty text-foreground ${NOTE}`}>
            These pieces are no longer available, so this order could not be completed. Your payment is on its way back to you in full.
          </p>
        ) : null}
        {invoiceFailed ? (
          <p role="status" className={`max-w-xl text-pretty text-foreground ${NOTE}`}>
            Your invoice could not be downloaded just now. Please try again in a moment.
          </p>
        ) : null}
      </div>
      {offerProfile ? <FinishProfile /> : null}
      {confirmed && brand ? (
        // Order confirmed on a wide screen: where the order is on the left, the receipt printer on the right, so both
        // sides are used. Narrower, the receipt comes first, so its question is in sight the moment the page opens and
        // the printer prints in view (it only prints while on screen), and where the order is follows under it.
        <div className="mt-8 grid items-start gap-10 md:mt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-16">
          <div className="lg:sticky lg:top-32">
            <OrderStatus order={o} v2={v2} actions={false} />
          </div>
          <div className="order-first mx-auto w-full max-w-md lg:order-none">
            <OrderReceipt order={o} brand={brand} tagline={tagline} />
          </div>
        </div>
      ) : null}
      <div className="mt-10 md:mt-14">
        <OrderView order={o} helpEmail={helpEmail} v2={v2} withStatus={!(confirmed && brand)} />
      </div>
      <div className="mt-12 flex flex-wrap gap-x-8">
        {/* The new store already has it at the top of the page. */}
        {v2 ? null : (
          <Link href="/account/orders" className={TEXT_BUTTON}>
            <ButtonIcon label="All your orders" />
            All your orders
          </Link>
        )}
        <Link href="/" className={TEXT_BUTTON}>
          <ButtonIcon label="Keep shopping" />
          Keep shopping
        </Link>
      </div>
    </section>
  );
}

/**
 * Whether the account has nothing of its profile yet (no picture, no About you answer, no saved size), as an account
 * that checked out with its name alone (U1). False whenever either read fails, so the offer is never shown by mistake.
 */
async function profileEmpty(): Promise<boolean> {
  const [me, sizes] = await Promise.all([callAccount("GET", "/v1/account/me"), callAccount("GET", "/v1/account/sizes")]);
  const p = me.ok ? shopperSchema.safeParse(me.body) : null;
  const s = sizes.ok ? sizesSchema.safeParse(sizes.body) : null;
  if (!p?.success || !s?.success) return false;
  const { picture, birth_day, age_range, gender } = p.data.profile;
  return picture === "" && birth_day === 0 && age_range === "" && gender === "" && Object.keys(s.data.mine).length === 0;
}
