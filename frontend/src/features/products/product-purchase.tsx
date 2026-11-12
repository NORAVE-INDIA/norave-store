"use client";

import { useState } from "react";

import type { Product } from "@/lib/api/products";
import { formatPrice, formatSaving } from "@/lib/format/price";

import { SizePicker } from "./size-picker";
import { stockLabel } from "./stock-label";

/** Price, size choice and stock line. The price follows the chosen size. No bag button until the cart exists. */
export function ProductPurchase({ product }: { product: Product }) {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => product.variants.find((v) => v.stock !== "sold_out")?.id ?? null,
  );
  const selected = product.variants.find((v) => v.id === selectedId) ?? null;
  const price = selected?.price_paise ?? product.price_paise;
  const mrp = selected ? selected.mrp_paise : product.mrp_paise;
  const saving = formatSaving(price, mrp);
  const stock = selected?.stock ?? product.stock;
  const line = stockLabel(stock, selected?.left) ?? "In stock";

  return (
    <div className="flex flex-col gap-8">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xl text-foreground">
        <span>{formatPrice(price)}</span>
        {mrp !== null && saving ? (
          <>
            <s className="text-base text-muted-foreground">{formatPrice(mrp)}</s>
            <span className="text-sm text-muted-foreground">{saving}</span>
          </>
        ) : null}
      </p>
      {product.variants.length > 0 ? (
        <SizePicker variants={product.variants} selectedId={selectedId} onSelect={setSelectedId} />
      ) : null}
      <p aria-live="polite" className="tracking-label text-[0.7rem] uppercase text-muted-foreground">
        {line}
      </p>
    </div>
  );
}
