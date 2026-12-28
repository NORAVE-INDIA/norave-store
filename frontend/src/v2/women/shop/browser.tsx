"use client";

import { V2_BROWSER } from "@/v2/collections/browser";
import { type BrowserDress, type BrowserProps, CollectionBrowser } from "@/features/collections/collection-browser";

import { HerCard, HerCardSkeleton } from "../her-card";
import { HER_GRID } from "./grid";

const HER_BROWSER: BrowserDress = { ...V2_BROWSER, Card: HerCard, Placeholder: HerCardSkeleton, grid: HER_GRID };

/** The pieces and filters of the women's side: the new store's own, with her cards. */
export function HerCollectionBrowser(props: BrowserProps) {
  return <CollectionBrowser {...props} dress={HER_BROWSER} />;
}
