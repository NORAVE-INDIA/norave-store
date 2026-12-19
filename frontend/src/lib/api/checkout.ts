import { z } from "zod";

import { imageSchema } from "@/lib/api/products";
import { formatPrice } from "@/lib/format/price";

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
  /** What a redeem code takes off this line in all, whole rupees (Phase 7). */
  discount_paise: z.number().default(0),
  // The piece's link and first photo, as in the bag; no photo shows the house mark.
  slug: z.string().default(""),
  image: imageSchema.nullable().catch(null).default(null),
});
export type PlanLine = z.infer<typeof planLineSchema>;

export const summarySchema = z.object({
  plan: z.object({
    lines: z.array(planLineSchema),
    left_out: z.number(),
    subtotal_paise: z.number(),
    discount_paise: z.number().default(0),
    total_paise: z.number(),
    // The redeem code that applies; or the code kept and, in plain words, why it gives nothing here (Phase 7).
    code: z.string().default(""),
    code_tried: z.string().default(""),
    code_problem: z.string().default(""),
  }),
  addresses: z.array(addressSchema),
  email: z.string(),
  // The account's name, so the first address starts with it (U1).
  name: z.string().default(""),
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

/** One piece of an order on Your orders, with the piece's main photo today. */
export const listPieceSchema = z.object({
  name: z.string(),
  size: z.string(),
  colour: z.string(),
  quantity: z.number(),
  image: imageSchema.nullable().catch(null).default(null),
});
export type ListPiece = z.infer<typeof listPieceSchema>;

export const orderLineSchema = z.object({
  number: z.string(),
  status: z.string(),
  total_paise: z.number(),
  // The redeem code the order was paid with and its saving (Phase 7): the order page's lines add up, and Your account
  // lists the codes used (7e3).
  code: z.string().default(""),
  discount_paise: z.number().default(0),
  test: z.boolean(),
  placed_at: z.string(),
  pieces: z.number(),
  refund: z.string(),
  // The courier is never named to a shopper and its site never linked (TRACKING-PAGE-PLAN.md): only the number.
  tracking_number: z.string().default(""),
  shipped_at: z.string().nullable().default(null),
  delivered_at: z.string().nullable().default(null),
  cancelled_at: z.string().nullable().default(null),
  // The day the courier expects to deliver, once it has said so.
  expected_by: z.string().nullable().default(null),
  // The tax invoice's number once the order is packed; only its owner is told.
  invoice_number: z.string().optional(),
  // The owner may ask to cancel (S10a1-2): paid or packed (not yet left us), nothing refunded, nothing asked yet.
  can_cancel: z.boolean().default(false),
  // When the owner asked to cancel, while the request waits for a decision.
  cancel_requested_at: z.string().nullable().default(null),
  // The pieces with their photos, on Your orders only.
  items: z.array(listPieceSchema).default([]),
  // The first order's number when this is an exchange order (5b5): its pieces were paid for by the returned ones.
  exchange_of: z.string().default(""),
});
export type OrderLine = z.infer<typeof orderLineSchema>;

/** Why a piece goes back (5b1): damaged, not the piece ordered, or another size. */
export const RETURN_REASONS = ["damaged", "wrong", "size"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export const RETURN_REASON_WORDS: Record<ReturnReason, string> = { damaged: "Damaged", wrong: "Not the piece I ordered", size: "Another size" };
/** A request's steps; Mission Control moves it on from asked (5b2 to 5b5). */
export const RETURN_STATES = ["asked", "approved", "refused", "pickup_booked", "on_its_way", "arrived", "refunded", "exchanged", "settled", "called_off"] as const;
export type ReturnState = (typeof RETURN_STATES)[number];
/** The most photos one request takes, as the store API allows. */
export const MAX_RETURN_PHOTOS = 4;

/** The most photos one review takes, and its words' bounds, as the store API allows (Phase 8). */
export const MAX_REVIEW_PHOTOS = 5;
/** The words' bounds; the page never names the minimum (owner 11 Dec 2026), it only holds Send until there are words. */
export const REVIEW_LETTERS = { min: 3, max: 1000 } as const;
/** The most a review photo may weigh as sent: five must fit the 1 MB a request carries (base64 is a third longer). */
export const REVIEW_PHOTO_BYTES = 135 * 1024;
export const REVIEW_STATES = ["waiting", "shown", "hidden", "returned"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

/** A piece's review as its buyer sees it: the store API words why it is not shown. */
export const reviewSchema = z.object({
  stars: z.number().int().min(1).max(5),
  body: z.string(),
  /** How it fitted (U5): small, true or large; "" for no answer. */
  fit: z.enum(["", "small", "true", "large"]).catch(""),
  state: z.enum(REVIEW_STATES).catch("waiting"),
  reason: z.string().default(""),
  photos: z.number().default(0),
  photos_shown: z.boolean().default(true),
  reply: z.string().default(""),
  written_at: z.string(),
});
export type LineReview = z.infer<typeof reviewSchema>;

/** The shopper's own review of a piece from its page (anyone may review, owner 11 Dec 2026), and the order in which they kept it, "" when none: the page then sends them there to review it as a verified buyer. */
export const openReviewSchema = z.object({
  review: reviewSchema.nullish().transform((r) => r ?? null),
  kept_order: z.string().catch(""),
});
export type OpenReview = z.infer<typeof openReviewSchema>;

export const orderPageSchema = orderLineSchema.extend({
  subtotal_paise: z.number(),
  delivery_paise: z.number(),
  // A gift (U7): Track your order then carries no prices. The note for the card comes only to its owner.
  gift: z.boolean().default(false),
  gift_note: z.string().default(""),
  // How it was paid, as the payment engine names it (upi, card, netbanking...); only its owner is told.
  payment_method: z.string().default(""),
  lines: z.array(
    z.object({
      name: z.string(),
      size: z.string(),
      colour: z.string(),
      quantity: z.number(),
      price_paise: z.number(),
      total_paise: z.number(),
      discount_paise: z.number().default(0),
      preorder: z.boolean(),
      batch_number: z.number().optional(),
      piece_numbers: z.array(z.number()),
      promise: z.string(),
      // Buy again (S10a1-2): the piece to add, its page, and whether the bag can take it now.
      variant_id: z.string().default(""),
      slug: z.string().default(""),
      buyable: z.boolean().default(false),
      image: imageSchema.nullable().catch(null).default(null),
      // Return or exchange (5b1): the piece is in a request already; the sizes it can change to, while one may be asked.
      in_return: z.boolean().default(false),
      sizes: z.array(z.object({ variant_id: z.string(), size: z.string(), available: z.boolean() })).nullish().transform((s) => s ?? []),
      // Reviews (Phase 8), only for its owner: the piece was kept, so a review may be written or changed; the one written.
      can_review: z.boolean().default(false),
      review: reviewSchema.nullish().transform((r) => r ?? null),
    }),
  ),
  address: z
    .object({ name: z.string(), line1: z.string(), line2: z.string(), landmark: z.string(), city: z.string(), state: z.string(), pincode: z.string() })
    .optional(),
  // Help with this order (S10a1-3): the order's tickets with their conversation, only for its owner.
  tickets: z
    .array(
      z.object({
        number: z.string(),
        topic: z.string(),
        state: z.enum(["open", "answered", "closed"]),
        outcome: z.string().default(""),
        opened_at: z.string(),
        closed_at: z.string().nullable().default(null),
        messages: z.array(z.object({ author: z.enum(["shopper", "team"]), body: z.string(), at: z.string() })).nullable().transform((m) => m ?? []),
      }),
    )
    .nullish()
    .transform((t) => t ?? []),
  // Return or exchange (5b1), only for its owner: the requests, whether one can be asked now and until when.
  returns: z
    .array(
      z.object({
        number: z.string(),
        state: z.enum(RETURN_STATES),
        refuse_reason: z.string().default(""),
        asked_at: z.string(),
        closed_at: z.string().nullable().default(null),
        photos: z.number().default(0),
        lines: z.array(
          z.object({
            name: z.string(),
            size: z.string(),
            quantity: z.number(),
            reason: z.enum(RETURN_REASONS),
            new_size: z.string().default(""),
            // Once settled (5b5): what became of the piece and its own refund.
            outcome: z.enum(["", "refund", "new_size", "send_back"]).catch("").default(""),
            refund_paise: z.number().default(0),
          }),
        ),
        // The pickup once Mission Control books it (5b3): the courier, its tracking number and the day it comes.
        pickup_courier: z.string().default(""),
        pickup_tracking: z.string().default(""),
        pickup_on: z.string().nullable().default(null),
        // Once settled (5b5): why a piece was sent back, the exchange order's number and the refund's step.
        send_back_reason: z.string().default(""),
        exchange_number: z.string().default(""),
        refund: z.string().default(""),
      }),
    )
    .nullish()
    .transform((r) => r ?? []),
  can_return: z.boolean().default(false),
  return_until: z.string().nullish().transform((d) => d ?? null),
  returns_closed: z.boolean().default(false),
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
export function orderState(status: string, refund: string, cancelRequested = false): string {
  if (refund === "processed" || status === "refunded") return "Refunded";
  if (cancelRequested && status === "paid") return "Cancellation requested";
  // A returned order left us and came back or was lost (13b-3d): refunded, never cancelled.
  if ((refund === "pending" || refund === "failed") && status === "returned") return "Refund on its way";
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

/** An order's total in a list: an exchange order (5b5) had nothing to pay, so it says so instead of ₹0. */
export function orderTotalWords(o: Pick<OrderLine, "total_paise" | "exchange_of">): string {
  return o.exchange_of ? "Exchange" : formatPrice(o.total_paise);
}

/** The reasons a shopper may pick when asking to cancel, as the store API checks them (S10a1-2). */
export const CANCEL_REASONS = ["changed_mind", "wrong_size", "found_elsewhere", "too_long"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];
/** The longest reason a shopper may write in their own words (the store API checks the same). */
export const MAX_REASON_WORDS = 200;
export const CANCEL_REASON_WORDS: Record<CancelReason, string> = {
  changed_mind: "Changed my mind",
  wrong_size: "Ordered the wrong size",
  found_elsewhere: "Found it elsewhere",
  too_long: "It takes too long",
};

/** What can have happened, for Help with this order (S10a1-3), as the store API checks them. */
export const TICKET_TOPICS = ["not_arrived", "damaged", "size", "cancel_change", "other"] as const;
export type TicketTopic = (typeof TICKET_TOPICS)[number];
export const TICKET_TOPIC_WORDS: Record<TicketTopic, string> = {
  not_arrived: "Not arrived",
  damaged: "Damaged or wrong piece",
  size: "Size exchange",
  cancel_change: "Cancel or change",
  other: "Something else",
};
/** The longest message a shopper may write. */
export const MAX_TICKET_WORDS = 2000;

/** The four steps every order shows, from paying to the door. */
export const ORDER_STEPS = ["Confirmed", "Packed", "On its way", "Delivered"] as const;

/** Which of ORDER_STEPS the order is on (0 to 3), or -1 for a cancelled, refunded or returned order. */
export function orderStep(status: string, refund: string): number {
  if (refund) return -1;
  return { paid: 0, packed: 1, shipped: 2, delivered: 3 }[status] ?? -1;
}

/** How long a delivered order keeps its large journey panel on Your orders: a day, then it joins the rest. */
export const JOURNEY_AFTER_DELIVERY_MS = 24 * 60 * 60 * 1000;

/** Whether an order is shown as a journey: on its way to the shopper, or delivered less than a day ago. */
export function onJourney(o: { status: string; refund: string; delivered_at: string | null }, now: number): boolean {
  const step = orderStep(o.status, o.refund);
  if (step < 0) return false;
  if (step < 3) return true;
  return o.delivered_at !== null && now - Date.parse(o.delivered_at) < JOURNEY_AFTER_DELIVERY_MS;
}

/** The tab an order sits under on Your orders, besides All. */
export function orderTab(o: { status: string; refund: string }): "open" | "cancelled" | "" {
  if (o.refund || o.status === "cancelled" || o.status === "refunded") return "cancelled";
  return o.status === "paid" || o.status === "packed" ? "open" : "";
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
