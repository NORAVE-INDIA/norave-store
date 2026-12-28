"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { track } from "@/lib/analytics/track";
import { type CollectionQuery, PAGE_SIZE, queryString } from "@/lib/api/collection-query";
import { type CollectionPage, morePageSchema } from "@/lib/api/collections";
import type { ProductCard } from "@/lib/api/products";
import { askSide, type Side } from "@/lib/side/side";

export type MoreState = {
  products: ProductCard[];
  total: number;
  cursor: string;
  loading: boolean;
  failed: boolean;
  loadMore: () => void;
  /** Goes on the element after the cards: when it nears the screen, the next page loads. */
  sentinel: (el: HTMLElement | null) => (() => void) | undefined;
};

type Loaded = { from: CollectionPage; products: ProductCard[]; cursor: string; total: number };

/** How far below the screen the end of the list may still be when the next page starts loading. */
const AHEAD = "800px 0px";

/**
 * The first page comes from the server; the next pages load as the shopper nears the end of the list, or presses
 * Show more. New picks bring a new first page from the server, and the list starts again from it. Every state here
 * belongs to one first page, so an answer for the old picks never blocks or changes the new list.
 */
export function useMoreProducts(source: string, initial: CollectionPage, query: CollectionQuery, side?: Side): MoreState {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadingFor, setLoadingFor] = useState<CollectionPage | null>(null);
  const [failedFor, setFailedFor] = useState<CollectionPage | null>(null);
  const current = loaded?.from === initial ? loaded : null;
  const products = current?.products ?? initial.products;
  const cursor = current ? current.cursor : initial.next_cursor;
  const total = current?.total ?? initial.total;
  const loading = loadingFor === initial;
  const failed = failedFor === initial;

  // The first page a load is running for, so a second load for the same list never starts.
  const busy = useRef<CollectionPage | null>(null);
  const latest = useRef({ initial, products, cursor, failed });
  useEffect(() => {
    latest.current = { initial, products, cursor, failed };
  });

  const loadMore = useCallback(async () => {
    const { initial: from, products: have, cursor: after } = latest.current;
    if (!after || busy.current === from) return;
    busy.current = from;
    setLoadingFor(from);
    try {
      const res = await fetch(askSide(`${source}?${queryString(query, { cursor: after, limit: PAGE_SIZE })}`, side), {
        headers: { accept: "application/json" },
      });
      if (!res.ok) throw new Error(`The next page answered ${res.status}`);
      const page = morePageSchema.parse(await res.json());
      // The picks changed while this page was on its way: its cards belong to the old list.
      if (latest.current.initial !== from) return;
      const seen = new Set(have.map((p) => p.slug));
      const next = [...have, ...page.products.filter((p) => !seen.has(p.slug))];
      setLoaded({ from, products: next, cursor: page.next_cursor, total: page.total });
      // The shop page and a collection share this list; the event's page tells them apart.
      track("load_more", { slug: from.collection.slug, shown: next.length });
      setFailedFor(null);
    } catch {
      if (latest.current.initial === from) setFailedFor(from);
    } finally {
      if (busy.current === from) busy.current = null;
      setLoadingFor((now) => (now === from ? null : now));
    }
  }, [source, query, side]);

  const loadRef = useRef(loadMore);
  useEffect(() => {
    loadRef.current = loadMore;
  });

  // Made again when the list grows or a new first page arrives, so a fresh watch checks at once whether the end is
  // still in view and loads the next page without waiting for a scroll.
  const count = products.length;
  const sentinel = useCallback(
    (el: HTMLElement | null) => {
      if (!el || count === 0 || !initial || typeof IntersectionObserver === "undefined") return undefined;
      const watch = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && !latest.current.failed) void loadRef.current();
        },
        { rootMargin: AHEAD },
      );
      watch.observe(el);
      return () => watch.disconnect();
    },
    [count, initial],
  );

  return { products, total, cursor, loading, failed, loadMore: () => void loadMore(), sentinel };
}
