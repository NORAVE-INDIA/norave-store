import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import V2SharePage from "@/app/(v2)/v2/s/[key]/page";
import { CollectionView } from "@/features/collections/collection-view";
import { Lookbook } from "@/features/products/lookbook";
import { V2_COLLECTION } from "@/v2/collections/dress";
import { V2_LOOKBOOK } from "@/v2/sections/lookbook-section";

const share = vi.hoisted(() => ({ kind: "collection" as "collection" | "lookbook" }));

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/lib/share-server", () => ({
  loadShare: async () => ({ state: "ready", share: { open: true, kind: share.kind, collection_slug: "boots", collection_name: "Boots", email: "", gate: "none" } }),
}));
vi.mock("@/lib/api/collections-load", () => ({ loadCollection: async () => ({ state: "ready", page: { collection: { slug: "boots" } } }) }));
vi.mock("@/lib/api/site", () => ({ loadSite: async () => ({ state: "unavailable" }) }));
vi.mock("@/lib/api/looks", () => ({ getLooks: async () => [{ id: "l1" }] }));

type Props = { children?: ReactNode };

/** Runs the share page as Next would: the route, its Suspense, then the async body, and returns what the body drew. */
async function drawn(): Promise<ReactElement[]> {
  const route = V2SharePage({ params: Promise.resolve({ key: "k" }), searchParams: Promise.resolve({}) }) as ReactElement<Props>;
  const suspense = (route.type as (p: unknown) => ReactElement<Props>)(route.props);
  const body = suspense.props.children as ReactElement<Props>;
  const tree = (await (body.type as (p: unknown) => Promise<ReactElement<Props>>)(body.props)) as ReactElement<Props>;
  return ([] as ReactNode[]).concat(tree.props.children).filter(isValidElement) as ReactElement[];
}

describe("a share link in the new store", () => {
  it("draws the shared collection in the new store's dress", async () => {
    share.kind = "collection";
    const grid = (await drawn()).find((e) => e.type === CollectionView);
    expect((grid?.props as { dress?: unknown }).dress).toBe(V2_COLLECTION);
  });

  it("draws the shared lookbook in the new store's dress", async () => {
    share.kind = "lookbook";
    const runway = (await drawn()).find((e) => e.type === Lookbook);
    expect((runway?.props as { dress?: unknown }).dress).toBe(V2_LOOKBOOK);
  });
});
