import type { Metadata } from "next";

import { OrderRoute, type OrderRouteProps } from "@/features/checkout/order-route";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** One order in the new store (Phase 19h): today's page with a way back on top and the order summary in full. */
export default function OrderPage(props: OrderRouteProps) {
  return <OrderRoute {...props} v2 />;
}
