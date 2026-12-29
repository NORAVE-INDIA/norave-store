"use client";

import type { ComponentProps } from "react";

import { type PurchaseDress, ProductPurchase } from "@/features/products/product-purchase";

import { Price } from "../kit/price";
import { BuyBar } from "./buy-bar";

/** The kit price, larger, with the line that says tax is in it. */
function V2Price({ paise, mrp }: { paise: number; mrp: number | null }) {
  return (
    <div className="grid gap-1">
      <Price paise={paise} mrp={mrp} className="text-2xl" />
      {paise > 0 ? <p className="text-xs text-muted-foreground">Inclusive of all taxes</p> : null}
    </div>
  );
}

const V2_PURCHASE: PurchaseDress = { Price: V2Price, heart: false, address: true, buyNow: true, Bar: BuyBar };
// In the card's quick sheet (19f4): the collection page's address is left alone.
const QUICK_PURCHASE: PurchaseDress = { Price: V2Price, heart: false, address: false };

/** The purchase block in the new store (Phase 19f1): the kit price, the heart on the photo, Buy now beside Add to bag, the slim bar at the top once they are passed. */
export function V2ProductPurchase(props: ComponentProps<typeof ProductPurchase>) {
  return <ProductPurchase {...props} dress={V2_PURCHASE} />;
}

/** The same purchase block in the card's quick sheet. */
export function QuickPurchase(props: ComponentProps<typeof ProductPurchase>) {
  return <ProductPurchase {...props} dress={QUICK_PURCHASE} />;
}
