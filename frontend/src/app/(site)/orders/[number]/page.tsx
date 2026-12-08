import type { Metadata } from "next";

import { OrderRoute, type OrderRouteProps } from "@/features/checkout/order-route";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** One of the shopper's own orders, and Order confirmed right after paying (features/checkout/order-route.tsx). */
export default function OrderPage(props: OrderRouteProps) {
  return <OrderRoute {...props} />;
}
