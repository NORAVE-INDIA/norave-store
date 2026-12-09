"use client";

import Link from "next/link";
import { type ComponentType, type ReactNode, useState } from "react";

import { SaveError, SaveHeart } from "@/features/account/save-heart";
import { useMySizes } from "@/features/account/use-my-sizes";
import { AddToBag } from "@/features/bag/add-to-bag";
import { useCodePrices } from "@/features/bag/use-code-prices";
import type { Batch } from "@/lib/api/batch";
import { track } from "@/lib/analytics/track";
import type { Product } from "@/lib/api/products";
import { formatPrice, formatSaving } from "@/lib/format/price";

import { BatchBlock, batchPause } from "./batch-block";
import { SizeGuideSheet } from "./size-guide-sheet";
import { hasChoice, SizePicker } from "./size-picker";
import { stockLabel } from "./stock-label";
import { useLiveBatch } from "./use-live-batch";
import { addressWith, startVariant } from "./variant-address";

/** A quiet link to a reading page beside the purchase: the size guide, how pre-orders work. */
function GuideLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="tracking-label inline-flex min-h-11 items-center self-start text-[0.7rem] uppercase text-muted-foreground underline underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground"
    >
      {children}
    </Link>
  );
}

function lowest(prices: number[]): number | undefined {
  return prices.length ? Math.min(...prices) : undefined;
}

/** The price with the shopper's code, under the plain price, said plainly: what it is, with which code, and when. */
function CodePriceLine({ paise, from, code, minimum }: { paise: number; from: boolean; code: string; minimum: number }) {
  return (
    <p className="-mt-5 flex flex-wrap items-baseline gap-x-2 text-sm text-foreground">
      <span aria-hidden className="size-1.5 shrink-0 translate-y-[-1px] rotate-45 bg-ink" />
      <span>
        {from ? "From " : ""}
        <span className="tabular-nums">{formatPrice(paise)}</span> with the code <span className="font-medium tracking-wide">{code}</span>
        {minimum > 0 ? ` on a bag of ${formatPrice(minimum)} or more` : ""}
      </span>
    </p>
  );
}

/** Today's price line: the price, and with a sale the MRP struck and the saving in words. */
function TodayPrice({ paise, mrp }: { paise: number; mrp: number | null }) {
  const saving = formatSaving(paise, mrp);
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xl text-foreground">
      <span>{formatPrice(paise)}</span>
      {mrp !== null && saving ? (
        <>
          <s className="text-base text-muted-foreground">{formatPrice(mrp)}</s>
          <span className="text-sm text-muted-foreground">{saving}</span>
        </>
      ) : null}
    </p>
  );
}

export const Plain = ({ children }: { children: ReactNode }) => <>{children}</>;

/**
 * The purchase block's dress: the new store passes its own price, keeps the heart on the photo instead, and holds the
 * button at the foot of a phone screen. Client components only, so the new store hands this over from its own client
 * file (as the collection browser does).
 */
export type PurchaseDress = {
  Price: ComponentType<{ paise: number; mrp: number | null }>;
  heart: boolean;
  /** Wraps the button that adds to the bag; the new store's copy also pins it to the foot of a phone screen. */
  Pin: ComponentType<{ children: ReactNode }>;
  /** Wraps the Notify me join; the new store's copy also holds a way to it at the foot of a phone screen. */
  Join: ComponentType<{ children: ReactNode }>;
  /** The chosen size goes in the page address; off where the block is not the page's own (the new store's quick sheet). */
  address: boolean;
};
export const TODAY_PURCHASE: PurchaseDress = { Price: TodayPrice, heart: true, Pin: Plain, Join: Plain, address: true };

/** The size and colour named in the page address. */
export type ProductChoice = { size?: string; colour?: string };

type Props = {
  product: Product;
  choice?: ProductChoice;
  sizeGuide?: boolean;
  /** A page called pre-orders is published: a Pre-order product links to it under its batch. */
  preorderGuide?: boolean;
  /** The Notify me join, drawn on the server. Shown only while the product is in Notify me. */
  notifySlot?: React.ReactNode;
  dress?: PurchaseDress;
};

/**
 * Price, size choice and what can be done with the piece. The price follows the chosen size, and the choice is kept
 * in the page address, so a shared link opens on it. By selling state: Notify me shows the join and no stock line,
 * Pre-order its batch and Reserve yours while the batch takes reservations (and the join for the next batch when it
 * does not), Ready to ship the stock line and Add to bag.
 */
export function ProductPurchase({ product, choice, sizeGuide = false, preorderGuide = false, notifySlot = null, dress = TODAY_PURCHASE }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => startVariant(product.variants, choice?.size, choice?.colour) ?? (product.sell_state === "ready" ? null : (product.variants[0]?.id ?? null)),
  );
  const selected = product.variants.find((v) => v.id === selectedId) ?? null;
  const price = selected?.price_paise ?? product.price_paise;
  const mrp = selected ? selected.mrp_paise : product.mrp_paise;
  // The shopper's redeem code on this piece (Phase 7): its price for the chosen size, or the lowest it gives.
  const withCode = useCodePrices(product.slug);
  const codePrice = selected ? withCode.prices[selected.id] : lowest(Object.values(withCode.prices));
  const stock = selected?.stock ?? product.stock;
  const line = stockLabel(stock, selected?.left) ?? "In stock";
  const state = product.sell_state;
  const sized = product.variants.some((v) => v.size !== "");
  // Your size for this kind (Phase 4): read for a signed in shopper only, outside the shared page.
  const kind = product.size_chart?.kind ?? "";
  const my = useMySizes(kind !== "" && kind !== "other");
  const yourSize = kind ? (my.sizes.mine[kind] ?? "") : "";
  // Sizes the size guide may pick: every size, except sold out ones when the piece is bought from stock.
  const pickableSizes = [...new Set(product.variants.filter((v) => v.size && (state !== "ready" || v.stock !== "sold_out")).map((v) => v.size))];

  const pick = (id: string) => {
    setSelectedId(id);
    const variant = product.variants.find((v) => v.id === id);
    if (!variant) return;
    // The address changes in place: no new step in the history and no page load.
    if (dress.address) window.history.replaceState(null, "", addressWith(window.location.href, variant));
    track("size_pick", { slug: product.slug, size: variant.size, ...(variant.colour ? { colour: variant.colour } : {}) });
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <dress.Price paise={price} mrp={mrp} />
        {dress.heart ? <SaveHeart slug={product.slug} name={product.name} variant="page" className="-mt-2 -mr-2.5" /> : null}
      </div>
      {codePrice !== undefined && withCode.code ? (
        <CodePriceLine paise={codePrice} from={!selected} code={withCode.code} minimum={withCode.min_order_paise} />
      ) : withCode.code && selected ? (
        // The code covers other sizes of this piece, not this one: said quietly, so the price going back makes sense.
        <p className="-mt-5 text-sm text-muted-foreground">
          The code <span className="font-medium tracking-wide">{withCode.code}</span> is for other sizes of this piece.
        </p>
      ) : null}
      <SaveError />
      {hasChoice(product.variants) || product.size_chart || product.fit_note ? (
        <div className="flex flex-col gap-3">
          {hasChoice(product.variants) ? (
            <SizePicker variants={product.variants} selectedId={selectedId} onSelect={pick} ignoreStock={state !== "ready"} yourSize={yourSize} />
          ) : null}
          {product.fit_note ? <p className="text-sm text-muted-foreground">{product.fit_note}</p> : null}
          {product.size_chart ? (
            <SizeGuideSheet
              product={product}
              guidePage={sizeGuide}
              chosen={selected?.size ?? null}
              yourSize={yourSize}
              onKeep={my.signedIn && kind !== "other" ? (size) => my.save.mutate({ kind, size }) : undefined}
              keeping={my.save.isPending}
              keepError={my.save.error?.message ?? ""}
              pickable={pickableSizes}
              onPick={(size) => {
                // The same colour in the new size when there is one, else the first of that size.
                const v =
                  product.variants.find((x) => x.size === size && x.colour === (selected?.colour ?? "")) ?? product.variants.find((x) => x.size === size);
                if (v) pick(v.id);
              }}
            />
          ) : sizeGuide && sized ? (
            <GuideLink href="/pages/size-guide">Size guide</GuideLink>
          ) : null}
        </div>
      ) : null}
      {state === "ready" ? (
        <div className="flex flex-col gap-4">
          <p aria-live="polite" className="tracking-label text-[0.7rem] uppercase text-muted-foreground">
            {line}
          </p>
          {/* A sold out button is not worth holding in reach. */}
          {stock === "sold_out" ? (
            <AddToBag variantId={selected?.id ?? null} soldOut />
          ) : (
            <dress.Pin>
              <AddToBag variantId={selected?.id ?? null} soldOut={false} />
            </dress.Pin>
          )}
        </div>
      ) : state === "preorder" ? (
        <div className="flex flex-col gap-2">
          <PreOrder slug={product.slug} initial={product.batch} variantId={selected?.id ?? null} notifySlot={<dress.Join>{notifySlot}</dress.Join>} Pin={dress.Pin} />
          {preorderGuide ? <GuideLink href="/pages/pre-orders">How pre-orders work</GuideLink> : null}
        </div>
      ) : (
        <dress.Join>{notifySlot}</dress.Join>
      )}
    </div>
  );
}

type PreOrderProps = {
  slug: string;
  initial: Batch | null;
  variantId: string | null;
  notifySlot: React.ReactNode;
  Pin: PurchaseDress["Pin"];
};

/**
 * A Pre-order piece: while its batch takes reservations, the batch block and Reserve yours (the piece goes in the
 * bag; its number is given when the payment is confirmed). When the batch is full, closed or not open yet, the
 * reason in words and the Notify me join, to hear when the next batch opens.
 */
function PreOrder({ slug, initial, variantId, notifySlot, Pin }: PreOrderProps) {
  const batch = useLiveBatch(slug, initial);
  if (batch?.state === "taking") {
    return (
      <div className="flex flex-col gap-6">
        <BatchBlock batch={batch} />
        <Pin>
          <AddToBag variantId={variantId} soldOut={false} label="Reserve yours" pending="Reserving" />
        </Pin>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="tracking-label text-[0.7rem] uppercase text-muted-foreground">Pre-order</p>
      <p aria-live="polite" className="text-sm text-foreground">
        {batchPause(batch)} Leave your details to hear when the next batch opens.
      </p>
      {notifySlot}
    </div>
  );
}
