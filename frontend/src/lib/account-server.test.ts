import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined) }),
  headers: async () => new Headers(),
}));

import { readCheckout } from "./account-server";

beforeEach(() => {
  jar.set("nv_b", "K".repeat(43));
  jar.set("nv_a", "S".repeat(43));
});
afterEach(() => vi.unstubAllGlobals());

/** Answers like the store, recording the paths asked for; the bag read fails when told to. */
function store(bag: { status: number; body?: unknown } = { status: 200, body: { merge_full: true } }) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL) => {
      asked.push(url.pathname);
      if (url.pathname === "/v1/bag") return new Response(JSON.stringify(bag.body ?? {}), { status: bag.status });
      return new Response(JSON.stringify({ plan: {} }), { status: 200 });
    }),
  );
  return asked;
}

describe("readCheckout", () => {
  it("joins the guest bag before reading checkout, so the bag added as a guest is never missed", async () => {
    const asked = store();
    const { res, mergeFull } = await readCheckout();
    expect(asked).toEqual(["/v1/bag", "/v1/checkout"]);
    expect(res.ok).toBe(true);
    expect(mergeFull).toBe(true);
  });

  it("reads checkout straight away when no guest bag is on the device", async () => {
    jar.delete("nv_b");
    const asked = store();
    await readCheckout();
    expect(asked).toEqual(["/v1/checkout"]);
  });

  it("lets checkout's own read handle a session that has ended, so the shopper is sent to sign in", async () => {
    const asked = store({ status: 401 });
    await readCheckout();
    expect(asked).toEqual(["/v1/bag", "/v1/checkout"]);
  });

  it("offers a retry instead of an empty or partial bag when the guest bag could not join", async () => {
    const asked = store({ status: 503 });
    const { res } = await readCheckout();
    expect(asked).toEqual(["/v1/bag"]);
    expect(res.ok ? "" : res.code).toBe("UNAVAILABLE");
  });
});
