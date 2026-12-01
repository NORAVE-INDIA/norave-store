import { z } from "zod";

import { imageSchema } from "@/lib/api/products";

/** Checkout, saved addresses and the shopper's orders, as the store API sends them (S9a). */

export const addressSchema = z.object({
  id: z.string(),
  full_name: z.string(),
  phone: z.string(),
  line1: z.string(),
  line2: z.string(),
  landmark: z.string(),
  city: z.string(),
  state_code: z.string(),
  pincode: z.string(),
  note: z.string(),
  gstin: z.string(),
  is_default: z.boolean(),
});
export type Address = z.infer<typeof addressSchema>;

export const stateSchema = z.object({ code: z.string(), name: z.string() });
export type State = z.infer<typeof stateSchema>;

export const addressListSchema = z.object({ addresses: z.array(addressSchema), states: z.array(stateSchema), saved: z.string().optional() });
export type AddressList = z.infer<typeof addressListSchema>;

export const planLineSchema = z.object({
  name: z.string(),
  size: z.string(),
  colour: z.string(),
  quantity: z.number(),
  price_paise: z.number(),
  total_paise: z.number(),
  preorder: z.boolean(),
  batch_number: z.number().optional(),
  promise: z.string(),
  // The piece's link and first photo, as in the bag; no photo shows the house mark.
  slug: z.string().default(""),
  image: imageSchema.nullable().catch(null).default(null),
});
export type PlanLine = z.infer<typeof planLineSchema>;

export const summarySchema = z.object({
  plan: z.object({ lines: z.array(planLineSchema), left_out: z.number(), subtotal_paise: z.number(), total_paise: z.number() }),
  addresses: z.array(addressSchema),
  email: z.string(),
  states: z.array(stateSchema),
  test: z.boolean(),
});
export type Summary = z.infer<typeof summarySchema>;

export const windowSchema = z.object({
  order_number: z.string(),
  engine: z.string().optional(),
  test: z.boolean().optional(),
  provider_order_id: z.string().optional(),
  amount_paise: z.number(),
  key_id: z.string().optional(),
  name: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  paid: z.boolean(),
});
export type PayWindow = z.infer<typeof windowSchema>;

export const doneSchema = z.object({ order_number: z.string(), paid: z.boolean(), refunded: z.boolean().optional() });

export const orderLineSchema = z.object({
  number: z.string(),
  status: z.string(),
  total_paise: z.number(),
  test: z.boolean(),
  placed_at: z.string(),
  pieces: z.number(),
  refund: z.string(),
});
export type OrderLine = z.infer<typeof orderLineSchema>;

export const orderPageSchema = orderLineSchema.extend({
  subtotal_paise: z.number(),
  delivery_paise: z.number(),
  lines: z.array(
    z.object({
      name: z.string(),
      size: z.string(),
      colour: z.string(),
      quantity: z.number(),
      price_paise: z.number(),
      total_paise: z.number(),
      preorder: z.boolean(),
      batch_number: z.number().optional(),
      piece_numbers: z.array(z.number()),
      promise: z.string(),
    }),
  ),
  address: z
    .object({ name: z.string(), line1: z.string(), line2: z.string(), landmark: z.string(), city: z.string(), state: z.string(), pincode: z.string() })
    .optional(),
  // The courier is never named to a shopper and its site never linked (TRACKING-PAGE-PLAN.md): only the number.
  tracking_number: z.string(),
  shipped_at: z.string().nullable().default(null),
  delivered_at: z.string().nullable().default(null),
  // The tax invoice's number once the order is packed; only its owner is told.
  invoice_number: z.string().optional(),
  // Where the parcel is, once it has been scanned, in NORAVÉ's own steps (TRACKING-PAGE-PLAN.md).
  parcel: z
    .object({
      step: z.string(),
      expected_by: z.string().nullable(),
      events: z.array(z.object({ id: z.number(), at: z.string(), step: z.string(), city: z.string() })),
    })
    .optional(),
});

/** The parcel's steps a shopper follows, in order. Needs attention is shown on its own, not as a step. */
export const PARCEL_STEPS = [
  { key: "left_us", label: "Left us" },
  { key: "on_the_road", label: "On the road" },
  { key: "out_for_delivery", label: "Out for delivery" },
  { key: "delivered", label: "Delivered" },
] as const;

/** A parcel step in the shopper's words. */
export function parcelStepLabel(step: string): string {
  if (step === "attention") return "A delay";
  return PARCEL_STEPS.find((s) => s.key === step)?.label ?? "";
}
export type OrderPage = z.infer<typeof orderPageSchema>;

/** An order number as printed, for example NRV-1001. */
export const ORDER_NUMBER = /^NRV-[0-9]{1,9}$/;

/** Where an order is, in the shopper's words. A refund in flight or done says so over the plain state. */
export function orderState(status: string, refund: string): string {
  if (refund === "processed" || status === "refunded") return "Refunded";
  if (refund === "pending" || refund === "failed") return "Cancelled, refund on its way";
  switch (status) {
    case "paid":
      return "Confirmed";
    case "packed":
      return "Packed";
    case "shipped":
      return "On its way";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Cancelled";
    case "returned":
      return "Returned";
    default:
      return "Being confirmed";
  }
}

/** A piece number as printed on a pre-order line: 7 becomes "07". */
export function pieceNumber(n: number): string {
  return String(n).padStart(2, "0");
}

/** The phone kept as +919876543210, shown as +91 98765 43210. */
export function showPhone(p: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(p);
  return m ? `+91 ${m[1]} ${m[2]}` : p;
}
