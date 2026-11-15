"use client";

import { useQuery } from "@tanstack/react-query";

import { type Batch, batchReplySchema } from "@/lib/api/batch";

/** How often an open product page reads the batch count again. */
const EVERY = 30_000;

async function readBatch(slug: string): Promise<Batch | null> {
  const res = await fetch(`/api/products/${slug}/batch`, { cache: "no-store", credentials: "same-origin" });
  if (!res.ok) throw new Error("The batch could not load.");
  return batchReplySchema.parse(await res.json()).batch;
}

/**
 * A product's batch, read live: the page starts with the batch it was drawn with, then reads the count every 30
 * seconds and when the shopper comes back to the tab, so the number shown is the number held. A failed read keeps
 * the last good answer.
 */
export function useLiveBatch(slug: string, initial: Batch | null): Batch | null {
  const { data } = useQuery({
    queryKey: ["batch", slug],
    queryFn: () => readBatch(slug),
    initialData: initial,
    initialDataUpdatedAt: 0,
    refetchInterval: EVERY,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  return data ?? null;
}
