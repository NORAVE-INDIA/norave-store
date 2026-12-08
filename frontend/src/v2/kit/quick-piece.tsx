"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect } from "react";

import { Markdown } from "@/components/shared/markdown";
import { V2_LABEL } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { useBagUi } from "@/features/bag/bag-provider";
import { NotifyBlock } from "@/features/notify/notify-block";

import { QuickPurchase } from "../product/purchase";
import { quickQuery } from "./quick-add";

/** At most this many of the piece's details, so the sheet stays a glance and the page keeps the rest. */
const DETAILS = 3;

/**
 * The rest of a piece opened from the rail, in the new store (19d): a few lines about it, its first details, and the
 * product page's own purchase block (sizes, the price, the batch, Add to bag or Reserve yours or Notify me), read
 * from the same store route as the card's quick sheet. While it loads, a skeleton of that block; if it cannot load,
 * `fallback` (the rail's own price, sizes and link) shows instead. The bag opening after Add to bag closes the sheet.
 */
export function QuickPiece({ slug, onClose, fallback }: { slug: string; onClose: () => void; fallback: React.ReactNode }) {
  // No retries: the rail's own price and sizes are a fine stand in, so the shopper never waits through them.
  const { data, isPending, isError } = useQuery({ ...quickQuery(slug), retry: false });
  const { open: bagOpen } = useBagUi();

  useEffect(() => {
    if (bagOpen) onClose();
  }, [bagOpen, onClose]);

  if (isError) return <>{fallback}</>;
  if (isPending) return <QuickPieceSkeleton />;
  const { product, notify } = data;
  const details = product.details.slice(0, DETAILS);
  return (
    <div className="flex flex-col gap-6">
      {product.description.trim() ? <Markdown text={product.description} className="line-clamp-4 text-sm leading-relaxed text-pretty text-muted-foreground" /> : null}
      {details.length > 0 ? (
        <dl className="grid gap-2 border-y border-border py-4 text-sm">
          {details.map((d) => (
            <div key={d.label} className="flex justify-between gap-6">
              <dt className={`text-[0.65rem] uppercase text-muted-foreground ${V2_LABEL}`}>{d.label}</dt>
              <dd className="text-right text-foreground">{d.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <QuickPurchase product={product} notifySlot={<NotifyBlock list={{ kind: "product", slug: product.slug }} words={notify} />} />
      <Link
        href={`/products/${product.slug}`}
        className="-mx-1.5 inline-flex min-h-11 items-center self-start rounded-full px-1.5 text-sm text-muted-foreground underline decoration-current/40 underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        See the whole piece
      </Link>
    </div>
  );
}

/** The loading view: two lines of words, a row of size chips and the button, as the loaded block lays them out. */
export function QuickPieceSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-6">
      <div className="grid gap-2">
        {[0, 1].map((i) => (
          <Skeleton key={i} className={`h-3.5 rounded-full ${skeletonWidth(i + 1)}`} />
        ))}
      </div>
      <Skeleton className="h-6 w-24 rounded-full" />
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-11 w-14 rounded-full" />
        ))}
      </div>
      <Skeleton className="h-12 w-full rounded-full" />
    </div>
  );
}
