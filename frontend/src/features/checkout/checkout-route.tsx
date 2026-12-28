import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { LoadingScreen } from "@/components/layout/loading-screen";
import { RetryButton } from "@/components/layout/retry-button";
import { OUTLINE_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { hasSessionCookie, readCheckout } from "@/lib/account-server";
import { BAG_MARK } from "@/lib/api/bag";
import { summarySchema } from "@/lib/api/checkout";
import { loadSite } from "@/lib/api/site";
import { CHECKOUT_WORDS } from "@/lib/checkout-words";

import { CheckoutView } from "./checkout-view";
import { CheckoutSkeleton } from "./skeletons";
import { ButtonIcon } from "@/components/shared/button-icon";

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
 * Checkout, today's page and the new store's (`stepped`: one step open at a time). Placing an order needs an account
 * (the order, its updates and Your orders hang on it), so a shopper who is not signed in signs in first and comes
 * straight back. Read fresh on every visit: today's prices, stock and batches, never a cached copy.
 */
export function CheckoutRoute({ stepped = false }: { stepped?: boolean }) {
  return (
    <section className="container-page flex-1 py-16 md:py-24 v2:pt-6 v2:md:pt-10">
      {/* The new store's checkout is enclosed (no dock, no shop links), so the way back to the bag sits in sight. */}
      {stepped ? (
        <Link href="/bag" className={`${TEXT_BUTTON} mb-4`}>
          <ButtonIcon label="Back to your bag" />
          Back to your bag
        </Link>
      ) : null}
      <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">Checkout</h1>
      <div className="mt-10 md:mt-14">
        <Suspense
          fallback={
            <LoadingScreen>
              <CheckoutSkeleton photos />
            </LoadingScreen>
          }
        >
          <CheckoutBody stepped={stepped} />
        </Suspense>
      </div>
    </section>
  );
}

/** The part read fresh: who is signed in, the bag as it will be charged and the saved addresses. */
async function CheckoutBody({ stepped }: { stepped: boolean }) {
  // Nobody signs in to be told their bag is empty: with no bag on this device, the bag page says so first.
  if (!(await hasSessionCookie())) redirect((await cookies()).has(BAG_MARK) ? "/sign-in?next=%2Fcheckout" : "/bag");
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
              <ButtonIcon label="Keep shopping" />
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

  return <CheckoutView summary={summary.data} brand={brand} words={words} mergeFull={mergeFull} stepped={stepped} />;
}
