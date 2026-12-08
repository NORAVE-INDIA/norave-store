import { CheckoutRoute } from "@/features/checkout/checkout-route";

export { metadata } from "@/app/(site)/checkout/page";

/** The new store's checkout: one step open at a time, Address then Pay (owner, 8 Dec 2026). */
export default function CheckoutPageV2() {
  return <CheckoutRoute stepped />;
}
