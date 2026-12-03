import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { RetryButton } from "@/components/layout/retry-button";
import { OUTLINE_BUTTON } from "@/components/shared/solid-button";
import { CheckoutView } from "@/features/checkout/checkout-view";
import { CheckoutSkeleton } from "@/features/checkout/skeletons";
import { hasSessionCookie, readCheckout } from "@/lib/account-server";
import { summarySchema } from "@/lib/api/checkout";
import { loadSite } from "@/lib/api/site";
import { CHECKOUT_WORDS } from "@/lib/checkout-words";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** A short page for when checkout cannot go on: an empty bag, or payments resting for a moment. */
function Stop({ title, line, action }: { title: string; line: string; action: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-6 border-t border-border py-16 text-center">
      <h2 className="font-luxe text-3xl text-balance text-ink">{title}</h2>
      <p className="max-w-md text-pretty text-muted-foreground">{line}</p>
      {action}
    </div>
  );
}

/**
 * Checkout. Placing an order needs an account (the order, its updates and Your orders hang on it), so a shopper who
 * is not signed in signs in first and comes straight back. Read fresh on every visit: today's prices, stock and
 * batches, never a cached copy.
 */
export default function CheckoutPage() {
  return (
    <section className="container-page flex-1 py-16 md:py-24">
      <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">Checkout</h1>
      <div className="mt-10 md:mt-14">
        {/* The loading steps fill a screen, so the footer never shows and then drops away when the steps arrive. */}
        <Suspense
          fallback={
            <div className="min-h-svh">
              <CheckoutSkeleton photos />
            </div>
          }
        >
          <CheckoutBody />
        </Suspense>
      </div>
    </section>
  );
}

/** The part read fresh: who is signed in, the bag as it will be charged and the saved addresses. */
async function CheckoutBody() {
  if (!(await hasSessionCookie())) redirect("/sign-in?next=%2Fcheckout");
  const [{ res, mergeFull }, site] = await Promise.all([readCheckout(), loadSite()]);
  if (!res.ok) {
    if (res.status === 401) redirect("/auth/ended?next=%2Fcheckout");
    if (res.code === "EMPTY_BAG")
      return (
        <Stop
          title="Nothing to check out yet."
          line={res.message}
          action={
            <Link href="/" className={`${OUTLINE_BUTTON} w-auto`}>
              Keep shopping
            </Link>
          }
        />
      );
    return <Stop title="Checkout could not open." line={res.message} action={<RetryButton />} />;
  }
  const summary = summarySchema.safeParse(res.body);
  if (!summary.success) return <Stop title="Checkout could not open." line="Please try again in a moment." action={<RetryButton />} />;
  const brand = site.state === "ready" ? site.site.brand.name : "";
  const words = site.state === "ready" ? site.site.checkout : CHECKOUT_WORDS;

  return <CheckoutView summary={summary.data} brand={brand} words={words} mergeFull={mergeFull} />;
}
