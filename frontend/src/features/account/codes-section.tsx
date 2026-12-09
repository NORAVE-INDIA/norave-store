import Link from "next/link";
import { z } from "zod";

import type { OrderLine } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

/** The orders a code's use counts on, as the store counts them: paid and not cancelled, returned or refunded. */
const COUNTED = new Set(["paid", "packed", "shipped", "delivered"]);

/** A code Mission Control keeps for this shopper alone: percent in whole percent, or an amount off. */
export const keptCodeSchema = z.object({
  code: z.string(),
  percent: z.number().int().optional(),
  off_paise: z.number().int().optional(),
  min_order_paise: z.number().int(),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable(),
  /** A code with its own saving on each product: each one by name. */
  each: z.array(z.object({ name: z.string(), percent: z.number().int().optional(), off_paise: z.number().int().optional() })).optional(),
});
export type KeptCode = z.infer<typeof keptCodeSchema>;

/** What a kept code gives, in a line: "15% off · on a bag of ₹2,500 or more · until 31 Dec 2026", or each product's own saving. */
function keptWords(k: KeptCode): string {
  return [
    k.each?.length
      ? k.each.map((e) => (e.percent ? `${e.percent}% off ${e.name}` : `${formatPrice(e.off_paise ?? 0)} off each ${e.name}`)).join(", ")
      : k.percent
        ? `${k.percent}% off`
        : `${formatPrice(k.off_paise ?? 0)} off`,
    k.min_order_paise > 0 ? `on a bag of ${formatPrice(k.min_order_paise)} or more` : "",
    k.starts_at ? `from ${formatInstantDay(k.starts_at)}` : "",
    k.ends_at ? `until ${formatInstantDay(k.ends_at)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The most orders Your orders reads; past it, Your codes says it shows the latest ones only. */
const LISTED = 50;

/**
 * Your codes (Phase 7, step 7e3): first the codes kept for this shopper alone (9 Dec 2026), each with what it gives and
 * a way to shop with it, then the codes they used, each with the order it came with and what it saved, newest first. An
 * order that was undone says its use went back.
 */
export function CodesSection({ orders, kept = [] }: { orders: OrderLine[]; kept?: KeptCode[] }) {
  const used = orders.filter((o) => o.code !== "");
  const latest = orders.length >= LISTED ? <p className="text-sm text-muted-foreground">From your latest {LISTED} orders.</p> : null;
  const forYou = kept.length ? <KeptCodes kept={kept} /> : null;
  if (used.length === 0) {
    return (
      <>
        {forYou}
        <p className="text-sm text-pretty text-muted-foreground">No codes used yet. A code you use at checkout shows here with its order.</p>
        {latest}
      </>
    );
  }
  return (
    <>
    {forYou}
    <ul className="flex list-none flex-col divide-y divide-border border-y border-border">
      {used.map((o) => (
        <li key={o.number}>
          <Link
            href={`/orders/${o.number}`}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4 transition-opacity duration-(--duration-base) hover:opacity-70"
          >
            <span className="flex min-w-0 flex-col gap-1">
              <span className="w-fit rounded-full border border-foreground/60 px-2.5 py-0.5 text-sm font-medium tracking-wide text-foreground">{o.code}</span>
              <span className="text-sm text-muted-foreground">
                {o.number} · {formatInstantDay(o.placed_at)}
                {o.test ? " · Test order" : ""}
              </span>
            </span>
            <span className="text-right text-sm text-muted-foreground">
              {!COUNTED.has(o.status) ? (
                "The order was undone, so this use does not count"
              ) : o.discount_paise > 0 ? (
                <>
                  Saved <span className="tabular-nums text-foreground">{formatPrice(o.discount_paise)}</span>
                </>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
    {latest}
    </>
  );
}

/**
 * The codes kept for this shopper: the code, what it gives, and a link that puts it in the bag. Under its own Kept for
 * you heading (titled) it leaves out the words the heading already says and the space before Your codes' own list.
 */
export function KeptCodes({ kept, titled = false }: { kept: KeptCode[]; titled?: boolean }) {
  return (
    <ul aria-label="Kept for you" className={cn("flex list-none flex-col divide-y divide-border border-y border-border", !titled && "mb-6")}>
      {kept.map((k) => (
        <li key={k.code} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
          <span className="flex min-w-0 flex-col gap-1">
            <span className="w-fit rounded-full border border-foreground px-2.5 py-0.5 text-sm font-medium tracking-wide text-foreground">{k.code}</span>
            <span className="text-sm text-muted-foreground">{titled ? keptWords(k) : `Kept for you · ${keptWords(k)}`}</span>
          </span>
          <Link
            href={`/shop?code=${encodeURIComponent(k.code)}`}
            className="inline-flex min-h-11 items-center text-sm text-foreground underline underline-offset-4 transition-opacity duration-(--duration-base) hover:opacity-70"
          >
            Shop with this code
          </Link>
        </li>
      ))}
    </ul>
  );
}
