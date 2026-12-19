import { afterEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>([["nv_a", "T".repeat(43)], ["nv_ah", "1"]]);
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
}));

import { NextRequest } from "next/server";

import { POST } from "./route";

const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
const pay = (body: unknown) =>
  POST(new NextRequest("http://localhost:3100/api/checkout/pay", { method: "POST", headers: own, body: JSON.stringify(body) }), {
    params: Promise.resolve({ action: "pay" }),
  });
const base = { address_id: "aaaaaaaa-0000-4000-8000-000000000001", key: "k".repeat(24), total_paise: 149900 };
const ok = () => vi.fn().mockResolvedValue(new Response(JSON.stringify({ order_number: "NRV-1001" }), { status: 200 }));

afterEach(() => vi.unstubAllGlobals());

describe("/api/checkout/pay", () => {
  it("carries a gift and its note to the store (U7)", async () => {
    const f = ok();
    vi.stubGlobal("fetch", f);
    expect((await pay({ ...base, gift: true, gift_note: "Happy birthday,\nwith love" })).status).toBe(200);
    expect(String(f.mock.calls[0][0])).toContain("/v1/checkout/pay");
    expect(JSON.parse(f.mock.calls[0][1].body as string)).toMatchObject({ gift: true, gift_note: "Happy birthday,\nwith love" });
  });

  it("still takes a Pay with no gift", async () => {
    const f = ok();
    vi.stubGlobal("fetch", f);
    expect((await pay(base)).status).toBe(200);
    expect(JSON.parse(f.mock.calls[0][1].body as string)).not.toHaveProperty("gift");
  });

  it("refuses a gift that is not yes or no, or an unknown field, without asking the store", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await pay({ ...base, gift: "yes" })).status).toBe(400);
    expect((await pay({ ...base, wrap: true })).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});
