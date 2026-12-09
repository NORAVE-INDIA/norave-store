import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadSearch } from "./load-search";

const searchStore = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/collections", () => ({ searchStore }));

const params = (p: Record<string, string>) => Promise.resolve(p);
const found = { query: "boot", products: [], collections: [], total: 0 };

beforeEach(() => searchStore.mockReset().mockResolvedValue(found));

describe("loadSearch", () => {
  it("asks for Offers only on a page that shows its chip", async () => {
    expect(await loadSearch(params({ q: " boot ", offers: "1" }), true)).toMatchObject({ q: "boot", offers: true, result: found });
    expect(searchStore).toHaveBeenLastCalledWith("boot", 24, { offers: true });
    // Today's page has no Offers chip, so a shared link with Offers shows every match.
    expect(await loadSearch(params({ q: "boot", offers: "1" }), false)).toMatchObject({ offers: false });
    expect(searchStore).toHaveBeenLastCalledWith("boot", 24, { offers: false });
  });

  it("never calls the API for words too short, and says so plainly when it fails", async () => {
    expect(await loadSearch(params({ q: "b" }), true)).toEqual({ q: "b", offers: false, result: null, failed: false });
    expect(searchStore).not.toHaveBeenCalled();
    searchStore.mockRejectedValueOnce(new Error("down"));
    expect(await loadSearch(params({ q: "boot" }), true)).toMatchObject({ result: null, failed: true });
  });
});
