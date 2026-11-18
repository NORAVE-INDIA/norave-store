import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const jarApi = {
  get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
  set: (k: string, v: string) => void jar.set(k, v),
  delete: (k: string) => void jar.delete(k),
};
vi.mock("next/headers", () => ({ cookies: async () => jarApi }));

import { NextRequest } from "next/server";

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
