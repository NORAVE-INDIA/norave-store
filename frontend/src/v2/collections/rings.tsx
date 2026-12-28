import { Suspense } from "react";

import { type CollectionsResult, loadCollections } from "@/lib/api/collections-load";
import { loadSite } from "@/lib/api/site";

import { CategoryRings, CategoryRingsSkeleton } from "../frame/rings";

/** The collection rings under the shop's or a collection's name, with their own wait so the name never waits for them. */
export function PageRings() {
  return (
    <Suspense fallback={<CategoryRingsSkeleton />}>
      <LiveRings />
    </Suspense>
  );
}

const listOf = (r: CollectionsResult) => (r.state === "ready" ? r.collections : []);

/** Mission Control's live collections (none while the list cannot be read), and each open side's own: a side leaves out a collection that only the other one fills. */
async function LiveRings() {
  const site = await loadSite();
  const state = site.state === "ready" ? site.site.women.state : "off";
  const [all, men, women] = await Promise.all([loadCollections(), state === "everyone" ? loadCollections("men") : null, state === "off" ? null : loadCollections("women")]);
  const collections = listOf(all);
  const filled = new Set(collections.filter((c) => c.count > 0).map((c) => c.slug));
  // A side whose list cannot be read shows the whole store's, never an empty row.
  const own = (r: CollectionsResult | null) => (r?.state === "ready" ? r.collections.filter((c) => c.count > 0 || !filled.has(c.slug)) : undefined);
  return <CategoryRings collections={collections} sides={{ men: own(men), women: own(women) }} />;
}
