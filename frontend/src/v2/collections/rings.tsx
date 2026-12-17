import { Suspense } from "react";

import { loadCollections } from "@/lib/api/collections-load";

import { CategoryRings, CategoryRingsSkeleton } from "../frame/rings";

/** The collection rings under the shop's or a collection's name, with their own wait so the name never waits for them. */
export function PageRings() {
  return (
    <Suspense fallback={<CategoryRingsSkeleton />}>
      <LiveRings />
    </Suspense>
  );
}

/** Mission Control's live collections (none while the list cannot be read). */
async function LiveRings() {
  const result = await loadCollections();
  return <CategoryRings collections={result.state === "ready" ? result.collections : []} />;
}
