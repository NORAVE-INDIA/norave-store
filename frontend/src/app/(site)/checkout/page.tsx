import type { Metadata } from "next";

import { CheckoutRoute } from "@/features/checkout/checkout-route";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** Checkout as today: who, where and Pay on one page (the body lives in features/checkout/checkout-route.tsx). */
export default function CheckoutPage() {
  return <CheckoutRoute />;
}
