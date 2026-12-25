import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadSearch } from "./load-search";

const searchStore = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/collections", async (original) => ({ ...(await original<typeof import("@/lib/api/collections")>()), searchStore }));
vi.mock("@/lib/api/pages-load", () => ({ loadStories: async () => ({ state: "unavailable" }) }));

const params = (p: Record<string, string | string[]>) => Promise.resolve(p);
const found = { query: "boot", products: [], collections: [], stories: [], total: 0 };

beforeEach(() => searchStore.mockReset().mockResolvedValue(found));

describe("loadSearch", () => {
  it("asks for Offers only on a page that shows its chip", async () => {
    expect(await loadSearch(params({ q: " boot ", offers: "1" }), true)).toMatchObject({ q: "boot", offers: true, result: found });
    expect(searchStore).toHaveBeenLastCalledWith("boot", 24, { offers: true, ai: true, drop: [] });
    // Today's page has no Offers chip, so a shared link with Offers shows every match.
    expect(await loadSearch(params({ q: "boot", offers: "1" }), false)).toMatchObject({ offers: false });
    expect(searchStore).toHaveBeenLastCalledWith("boot", 24, { offers: false, ai: false, drop: [] });
  });

  it("lets Groq read only the new store's search, and keeps only the parts a shopper may close, once each", async () => {
    await loadSearch(params({ q: "black boots size 32", drop: ["sizes", "everything", "sizes", "colours"] }), true);
    expect(searchStore).toHaveBeenLastCalledWith("black boots size 32", 24, { offers: false, ai: true, drop: ["sizes", "colours"] });
    await loadSearch(params({ q: "black boots size 32", drop: "sizes" }), false);
    expect(searchStore).toHaveBeenLastCalledWith("black boots size 32", 24, { offers: false, ai: false, drop: [] });
  });

  it("never calls the API for words too short, and says so plainly when it fails", async () => {
    expect(await loadSearch(params({ q: "b" }), true)).toEqual({ q: "b", offers: false, drop: [], result: null, failed: false });
    expect(searchStore).not.toHaveBeenCalled();
    searchStore.mockRejectedValueOnce(new Error("down"));
    expect(await loadSearch(params({ q: "boot" }), true)).toMatchObject({ result: null, failed: true });
  });
});
