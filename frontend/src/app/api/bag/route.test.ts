import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const jarApi = {
  get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
  set: (k: string, v: string) => void jar.set(k, v),
  delete: (k: string) => void jar.delete(k),
};
vi.mock("next/headers", () => ({ cookies: async () => jarApi }));

import { NextRequest } from "next/server";

import { GET as PIECE } from "./code/piece/[slug]/route";
import { POST as TRY_CODE } from "./code/route";
import { DELETE, PATCH } from "./lines/[id]/route";
import { GET, POST } from "./route";

const KEY = "K".repeat(43);
const VARIANT = "aaaaaaaa-0000-4000-8000-000000000001";
const LINE = "bbbbbbbb-0000-4000-8000-000000000001";
const VISIT = "cccccccc-0000-4000-8000-000000000001";
const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
const BAG = { lines: [], count: 0, subtotal_paise: 0 };

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = own) {
  return new NextRequest(`http://localhost:3100${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
function api(status: number, body: unknown) {
  const f = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
}
const sentHeaders = (f: ReturnType<typeof vi.fn>) => f.mock.calls[0][1].headers as Record<string, string>;
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => jar.clear());
afterEach(() => vi.unstubAllGlobals());

describe("/api/bag", () => {
  it("reads the bag with the key from the cookie, never from the page", async () => {
    jar.set("nv_b", KEY);
    const f = api(200, BAG);
    const res = await GET(req("GET", "/api/bag", undefined, { "x-norave-bag-key": "evil" }));
    expect(res.status).toBe(200);
    expect(sentHeaders(f)["x-norave-bag-key"]).toBe(KEY);
  });

  it("sends the session from its cookie, and for the account's bag drops the guest key and keeps the mark", async () => {
    const TOKEN = "T".repeat(43);
    jar.set("nv_b", KEY);
    jar.set("nv_a", TOKEN);
    const f = api(200, { ...BAG, account: true, merge_full: true, count: 2 });
    const res = await GET(req("GET", "/api/bag", undefined, { "x-norave-session": "evil" }));
    expect(sentHeaders(f)["x-norave-session"]).toBe(TOKEN);
    expect(await res.json()).toEqual({ ...BAG, merge_full: true, count: 2 });
    expect(jar.has("nv_b")).toBe(false);
    expect(jar.get("nv_bh")).toBe("1");
  });

  it("sends no session when the browser is signed out", async () => {
    const f = api(200, BAG);
    await GET(req("GET", "/api/bag"));
    expect(sentHeaders(f)["x-norave-session"]).toBeUndefined();
  });

  it("sends no key when the browser has no bag", async () => {
    const f = api(200, BAG);
    await GET(req("GET", "/api/bag"));
    expect(sentHeaders(f)["x-norave-bag-key"]).toBeUndefined();
  });

  it.each([
    ["another site", { "sec-fetch-site": "cross-site", "content-type": "application/json" }],
    ["a form post", { "sec-fetch-site": "same-origin", "content-type": "application/x-www-form-urlencoded" }],
  ])("refuses an add from %s without calling the store", async (_n, headers) => {
    const f = api(200, BAG);
    expect((await POST(req("POST", "/api/bag", { variant: VARIANT, quantity: 1 }, headers))).status).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });

  it("keeps a new bag's key in the cookie and never shows it to the page, and sends the visit", async () => {
    jar.set("nv_s", VISIT);
    const f = api(200, { ...BAG, key: KEY, count: 1 });
    const res = await POST(req("POST", "/api/bag", { variant: VARIANT, quantity: 1 }));
    expect(await res.json()).toEqual({ ...BAG, count: 1 });
    expect(jar.get("nv_b")).toBe(KEY);
    expect(jar.get("nv_bh")).toBe("1");
    expect(JSON.parse(f.mock.calls[0][1].body as string)).toEqual({ variant: VARIANT, quantity: 1, visit: VISIT });
  });

  it("refuses a bad size or quantity before calling the store", async () => {
    const f = api(200, BAG);
    expect((await POST(req("POST", "/api/bag", { variant: "x", quantity: 1 }))).status).toBe(400);
    expect((await POST(req("POST", "/api/bag", { variant: VARIANT, quantity: 11 }))).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it("passes on the store's refusal in plain words", async () => {
    api(409, { error: { code: "SOLD_OUT", message: "This size has just sold out." } });
    const res = await POST(req("POST", "/api/bag", { variant: VARIANT, quantity: 1 }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: "SOLD_OUT", message: "This size has just sold out." } });
  });
});

describe("/api/bag/lines/[id]", () => {
  it("changes and removes a line for this site's own pages only", async () => {
    jar.set("nv_b", KEY);
    let f = api(200, BAG);
    expect((await PATCH(req("PATCH", `/api/bag/lines/${LINE}`, { quantity: 3 }), params(LINE))).status).toBe(200);
    expect(f.mock.calls[0][0].toString()).toContain(`/v1/bag/lines/${LINE}`);
    f = api(200, BAG);
    expect((await DELETE(req("DELETE", `/api/bag/lines/${LINE}`), params(LINE))).status).toBe(200);
    expect(f.mock.calls[0][1].method).toBe("DELETE");
    f = api(200, BAG);
    expect((await DELETE(req("DELETE", `/api/bag/lines/${LINE}`, undefined, { "sec-fetch-site": "cross-site" }), params(LINE))).status).toBe(403);
    expect((await PATCH(req("PATCH", "/api/bag/lines/nope", { quantity: 3 }), params("nope"))).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });
});

// Phase 7, 7b2: a kept redeem code the store no longer knows is forgotten, so it stops counting as a wrong try.
describe("a kept redeem code", () => {
  it("is forgotten when the bag says it is no longer a code, and sent while it is", async () => {
    jar.set("nv_redeem", "OLDCODE1");
    jar.set("nv_rm", "1");
    const f = api(200, { ...BAG, code_tried: "OLDCODE1", code_problem: "That code does not work." });
    await GET(req("GET", "/api/bag"));
    expect(sentHeaders(f)["x-norave-code"]).toBe("OLDCODE1");
    expect(jar.has("nv_redeem")).toBe(false);
    expect(jar.has("nv_rm")).toBe(false);
    // A code kept but not yet working (a minimum bag) stays.
    jar.set("nv_redeem", "BIG500");
    api(200, { ...BAG, code_tried: "BIG500", code_problem: "This code is for a bag of ₹3,000 or more.", code_keep: true });
    await GET(req("GET", "/api/bag"));
    expect(jar.get("nv_redeem")).toBe("BIG500");
  });

  it("is forgotten when the product page finds it is no longer a code", async () => {
    jar.set("nv_redeem", "OLDCODE1");
    jar.set("nv_rm", "1");
    api(200, { known: false, code: "", min_order_paise: 0, prices: {} });
    await PIECE(req("GET", "/api/bag/code/piece/ranch-hat"), { params: Promise.resolve({ slug: "ranch-hat" }) });
    expect(jar.has("nv_redeem")).toBe(false);
    expect(jar.has("nv_rm")).toBe(false);
  });

  it("asks for the best code of the signed in shopper while none is kept, and forgets nothing (G2)", async () => {
    jar.set("nv_a", "S".repeat(43));
    const best = { known: false, code: "WELCOME10", min_order_paise: 0, prices: {}, offered: true, first_order: true };
    const f = api(200, best);
    const res = await PIECE(req("GET", "/api/bag/code/piece/ranch-hat"), { params: Promise.resolve({ slug: "ranch-hat" }) });
    expect(sentHeaders(f)).toMatchObject({ "x-norave-session": "S".repeat(43) });
    expect(sentHeaders(f)).not.toHaveProperty("x-norave-code");
    expect(await res.json()).toEqual(best);
  });

  it("says the minute's limit on codes as a limit on codes", async () => {
    api(429, { error: { code: "RATE_LIMITED", message: "Too many requests." } });
    const res = await TRY_CODE(req("POST", "/api/bag/code", { code: "GUESS001" }));
    expect((await res.json()).error.message).toBe("That is a lot of codes in a minute. Please wait a moment, then try again.");
  });

  it("says the day's limit on wrong codes in its own words", async () => {
    api(429, { error: { code: "TOO_MANY_CODES", message: "Too many codes were tried from here today. Please try again tomorrow." } });
    const res = await TRY_CODE(req("POST", "/api/bag/code", { code: "GUESS001" }));
    expect(res.status).toBe(429);
    expect((await res.json()).error.message).toBe("Too many codes were tried from here today. Please try again tomorrow.");
  });
});
