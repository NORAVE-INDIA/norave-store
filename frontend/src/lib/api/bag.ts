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
});

export const bagSchema = z.object({
  lines: z.array(bagLineSchema),
  count: z.number().int(),
  subtotal_paise: z.number(),
  /** Signing in joined this device's bag to the account's, and some pieces were left out (20 at most). */
  merge_full: z.boolean().optional(),
});

export type BagLine = z.infer<typeof bagLineSchema>;
export type Bag = z.infer<typeof bagSchema>;

export const EMPTY_BAG: Bag = { lines: [], count: 0, subtotal_paise: 0 };

/** The bag after one line's quantity changes, before the store answers: the line moves at once. */
export function withQuantity(bag: Bag, lineId: string, quantity: number): Bag {
  return totals(bag.lines.map((l) => (l.id === lineId ? { ...l, quantity } : l)));
}

/** The bag after one line is taken out, before the store answers. */
export function withoutLine(bag: Bag, lineId: string): Bag {
  return totals(bag.lines.filter((l) => l.id !== lineId));
}

/** A line that cannot go to checkout: gone, or its batch is full or closed. It stays in the bag until removed. */
export function isOut(l: BagLine): boolean {
  return l.note === "gone" || l.note === "batch_full" || l.note === "batch_closed";
}

/** The count and subtotal of some lines, leaving out what is no longer available, as the store API counts them. */
export function totals(lines: BagLine[]): Bag {
  const live = lines.filter((l) => !isOut(l));
  return {
    lines,
    count: live.reduce((n, l) => n + l.quantity, 0),
    subtotal_paise: live.reduce((n, l) => n + l.quantity * l.price_paise, 0),
  };
}
