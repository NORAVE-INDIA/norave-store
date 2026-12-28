import { z } from "zod";

/** The browser's bag key, in an HttpOnly cookie only the store's own routes read. */
export const BAG_COOKIE = "nv_b";
/** A mark the page can read, holding only "1": this browser has a bag, so the page asks for it. */
export const BAG_MARK = "nv_bh";
/** A bag lasts 30 days after its last change. */
export const BAG_S = 30 * 24 * 60 * 60;
export const BAG_KEY = /^[A-Za-z0-9_-]{43}$/;
export const LINE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The most of one piece on a line, as the store API allows. */
export const MAX_QUANTITY = 10;

const imageSchema = z
  .object({
    alt: z.string(),
    width: z.number(),
    height: z.number(),
    sources: z.array(z.object({ width: z.number(), src: z.string() })),
  })
  .nullable()
  .catch(null);

export const bagLineSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  size: z.string(),
  /** The piece comes in another size too, so the free size exchange means something (G4). */
  other_sizes: z.boolean().default(false),
  colour: z.string(),
  quantity: z.number().int(),
  max: z.number().int(),
  price_paise: z.number(),
  mrp_paise: z.number().nullable(),
  price_added_paise: z.number(),
  image: imageSchema,
  /**
   * What changed since the piece was added: the price, fewer left, no longer available, or (a Pre-order piece) its
   * batch is full or not taking reservations.
   */
  note: z.enum(["", "price_changed", "lowered", "gone", "batch_full", "batch_closed"]).catch(""),
  /** The batch of a Pre-order line and the day it is dispatched by. */
  batch: z.object({ label: z.string(), dispatch_by: z.string().nullable().catch(null) }).nullable().catch(null).default(null),
  /** What a redeem code takes off this line in all, whole rupees (Phase 7); 0 when no code covers it. */
  discount_paise: z.number().default(0),
});

/** A code the bag shows by itself (G2): what it saves on this bag, or how much more the bag needs for it. */
const bagOfferSchema = z.object({ code: z.string(), saves_paise: z.number(), short_paise: z.number(), first_order: z.boolean() });

export const bagSchema = z.object({
  lines: z.array(bagLineSchema),
  count: z.number().int(),
  subtotal_paise: z.number(),
  /** A redeem code's saving and the total after it (Phase 7). */
  discount_paise: z.number().default(0),
  total_paise: z.number(),
  /** The code that applies; or the code kept or tried and, in plain words, why it gives nothing here. */
  code: z.string().default(""),
  code_tried: z.string().default(""),
  code_problem: z.string().default(""),
  /** The code exists, so it is kept for this browser even while it gives nothing yet. */
  code_keep: z.boolean().default(false),
  /** Codes this shopper may use here, the best saving first; with a code in use, only a better one. */
  offers: z.array(bagOfferSchema).default([]).catch([]),
  /** Signing in joined this device's bag to the account's, and some pieces were left out (20 at most). */
  merge_full: z.boolean().optional(),
});

export type BagLine = z.infer<typeof bagLineSchema>;
export type Bag = z.infer<typeof bagSchema>;
export type BagOffer = z.infer<typeof bagOfferSchema>;

export const EMPTY_BAG: Bag = { lines: [], count: 0, subtotal_paise: 0, discount_paise: 0, total_paise: 0, code: "", code_tried: "", code_problem: "", code_keep: false, offers: [] };

/** The bag after one line's quantity changes, before the store answers: the line moves at once. */
export function withQuantity(bag: Bag, lineId: string, quantity: number): Bag {
  // A code's saving moves with the pieces until the store answers with the exact figure.
  const each = (l: BagLine) => (l.quantity > 0 ? Math.floor(l.discount_paise / l.quantity / 100) * 100 : 0);
  return totals(bag.lines.map((l) => (l.id === lineId ? { ...l, quantity, discount_paise: each(l) * quantity } : l)), bag);
}

/** The bag after one line is taken out, before the store answers. */
export function withoutLine(bag: Bag, lineId: string): Bag {
  return totals(bag.lines.filter((l) => l.id !== lineId), bag);
}

/** A line that cannot go to checkout: gone, or its batch is full or closed. It stays in the bag until removed. */
export function isOut(l: BagLine): boolean {
  return l.note === "gone" || l.note === "batch_full" || l.note === "batch_closed";
}

/**
 * The count, subtotal, saving and total of some lines, leaving out what is no longer available, as the store API
 * counts them. The code stays as the bag had it (from), until the store says otherwise.
 */
export function totals(lines: BagLine[], from: Bag = EMPTY_BAG): Bag {
  const live = lines.filter((l) => !isOut(l));
  const subtotal = live.reduce((n, l) => n + l.quantity * l.price_paise, 0);
  const saving = from.code ? live.reduce((n, l) => n + l.discount_paise, 0) : 0;
  return {
    ...from,
    merge_full: undefined,
    lines,
    count: live.reduce((n, l) => n + l.quantity, 0),
    subtotal_paise: subtotal,
    discount_paise: saving,
    total_paise: subtotal - saving,
  };
}
