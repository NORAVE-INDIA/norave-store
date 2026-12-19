/**
 * The checkout words shown when Mission Control has published none (the same defaults Mission Control shows faintly
 * in its Checkout words card). Kept in a plain file, not a client one, so the server can read them too.
 */
export const CHECKOUT_WORDS = {
  lede: "Three short steps, then your pieces are reserved in your name.",
  note1_title: "Paid in full, safely",
  note1_line: "Your card details never touch our site.",
  note2_title: "Complimentary delivery",
  note2_line: "Packed by hand and sent to your door. [How delivery works](/pages/shipping)",
  note3_title: "Full refund",
  note3_line: "Cancel any time until your order leaves us. [How refunds work](/pages/refunds)",
  pay_line: "UPI, cards and netbanking, secured by Razorpay.",
  /** Under This is a gift (U7), once it is on. */
  gift_line: "We leave every price out of the parcel and print your note on a NORAVÉ card.",
  closing: "Made in small batches. Each piece is numbered.",
} as const;

export type CheckoutWords = Record<keyof typeof CHECKOUT_WORDS, string>;
