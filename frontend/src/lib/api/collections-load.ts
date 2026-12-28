import { cacheLife, cacheTag } from "next/cache";

import type { Side } from "@/lib/side/side";

import { type CollectionCard, type CollectionPage, getCollection, getShop, listCollections } from "./collections";

const KEEP = { stale: 30, revalidate: 30, expire: 600 };
const DROP = { stale: 0, revalidate: 0, expire: 0 };

export type CollectionsResult = { state: "ready"; collections: CollectionCard[] } | { state: "unavailable" };

/** Every live collection (with one side's covers and counts when named), kept for 30 seconds like the API. A failure is never kept. */
export async function loadCollections(side?: Side): Promise<CollectionsResult> {
  "use cache";
  cacheTag("collections");
  try {
    const collections = await listCollections(side);
    cacheLife(KEEP);
    return { state: "ready", collections };
  } catch {
    cacheLife(DROP);
    return { state: "unavailable" };
  }
}

export type CollectionResult = { state: "ready"; page: CollectionPage } | { state: "missing" } | { state: "unavailable" };

/** The first page of a collection for the shopper's picks (a query string from queryString): found, missing or down. */
export async function loadCollection(slug: string, query: string, side?: Side): Promise<CollectionResult> {
  "use cache";
  cacheTag("collections");
  try {
    const page = await getCollection(slug, query, side);
    cacheLife(KEEP);
    return page ? { state: "ready", page } : { state: "missing" };
  } catch {
    cacheLife(DROP);
    return { state: "unavailable" };
  }
}

export type ShopResult = { state: "ready"; page: CollectionPage } | { state: "unavailable" };

/** The first page of the shop for the shopper's picks, kept like a collection page. Products change it. */
export async function loadShop(query: string, side?: Side): Promise<ShopResult> {
  "use cache";
  cacheTag("products");
  try {
    const page = await getShop(query, side);
    cacheLife(KEEP);
    return { state: "ready", page };
  } catch {
    cacheLife(DROP);
    return { state: "unavailable" };
  }
}
