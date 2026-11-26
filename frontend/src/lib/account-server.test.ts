import { afterEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>([
  ["nv_b", "K".repeat(43)],
  ["nv_a", "S".repeat(43)],
]);
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined) }),
  headers: async () => new Headers(),
}));

import { readCheckout } from "./account-server";

afterEach(() => vi.unstubAllGlobals());

describe("readCheckout", () => {
  it("joins the guest bag before reading checkout, so the bag added as a guest is never missed", async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL) => {
        asked.push(url.pathname);
        return new Response(JSON.stringify(url.pathname === "/v1/bag" ? { merge_full: true } : { plan: {} }), { status: 200 });
      }),
    );
    const { res, mergeFull } = await readCheckout();
    expect(asked).toEqual(["/v1/bag", "/v1/checkout"]);
    expect(res.ok).toBe(true);
    expect(mergeFull).toBe(true);
  });
});
