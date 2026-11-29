import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined) }),
  headers: async () => new Headers({ "x-norave-client-ip": "203.0.113.7" }),
}));

import { joinGuestBag } from "./bag-server";

const KEY = "K".repeat(43);
const SESSION = "S".repeat(43);

beforeEach(() => jar.clear());
afterEach(() => vi.unstubAllGlobals());

describe("joinGuestBag", () => {
  it("reads the bag once with the guest key and the session, so the guest bag joins the account", async () => {
    jar.set("nv_b", KEY);
    jar.set("nv_a", SESSION);
    const f = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    await joinGuestBag();
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toMatch(/\/v1\/bag$/);
    expect(init.headers["x-norave-bag-key"]).toBe(KEY);
    expect(init.headers["x-norave-session"]).toBe(SESSION);
  });

  it("does nothing without a guest bag or without a session", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    jar.set("nv_a", SESSION);
    await joinGuestBag();
    jar.clear();
    jar.set("nv_b", KEY);
    await joinGuestBag();
    expect(f).not.toHaveBeenCalled();
  });

  it("passes on that some guest pieces were left out, so checkout can say so", async () => {
    jar.set("nv_b", KEY);
    jar.set("nv_a", SESSION);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ merge_full: true }), { status: 200 })));
    await expect(joinGuestBag()).resolves.toEqual({ mergeFull: true, failed: false });
  });

  it("says the join failed when the store cannot be reached or refuses", async () => {
    jar.set("nv_b", KEY);
    jar.set("nv_a", SESSION);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(joinGuestBag()).resolves.toEqual({ mergeFull: false, failed: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ merge_full: true }), { status: 429 })));
    await expect(joinGuestBag()).resolves.toEqual({ mergeFull: false, failed: true });
  });
});
