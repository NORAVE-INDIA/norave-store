import { afterEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>([["nv_a", "T".repeat(43)], ["nv_ah", "1"]]);
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
}));

import { NextRequest } from "next/server";

import { POST } from "./route";

const VARIANT = "aaaaaaaa-0000-4000-8000-000000000001";
const ORDER = {
  number: "NRV-1001", status: "delivered", total_paise: 149900, test: false, placed_at: "2026-12-01T10:00:00Z", pieces: 1, refund: "",
  subtotal_paise: 149900, delivery_paise: 0,
  lines: [{ name: "Classic Belt", size: "M", colour: "", quantity: 1, price_paise: 149900, total_paise: 149900, preorder: false, piece_numbers: [], promise: "", variant_id: VARIANT, slug: "classic-belt", can_review: true }],
};
const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
const send = (body: unknown) =>
  POST(new NextRequest("http://localhost:3100/api/orders/NRV-1001/reviews", { method: "POST", headers: own, body: JSON.stringify(body) }), {
    params: Promise.resolve({ number: "NRV-1001" }),
  });
const review = { variant_id: VARIANT, stars: 5, body: "Soft leather and it sits well.", photos: [], keep_photos: true };

afterEach(() => vi.unstubAllGlobals());

describe("/api/orders/[number]/reviews", () => {
  it("carries how a piece fitted to the store (U5)", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify(ORDER), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const res = await send({ ...review, fit: "true" });
    expect(res.status).toBe(200);
    expect(String(f.mock.calls[0][0])).toContain(`/v1/orders/NRV-1001/reviews/${VARIANT}`);
    expect(JSON.parse(f.mock.calls[0][1].body as string)).toMatchObject({ stars: 5, fit: "true" });
  });

  it("sends no fit answer when the page sends none", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify(ORDER), { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect((await send(review)).status).toBe(200);
    expect(JSON.parse(f.mock.calls[0][1].body as string)).toMatchObject({ fit: "" });
  });

  it("refuses a fit that is not an answer, without asking the store", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await send({ ...review, fit: "medium" })).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});
