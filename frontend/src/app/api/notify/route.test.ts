import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.fn();
vi.mock("next/cache", () => ({ revalidateTag: (...a: unknown[]) => revalidateTag(...a) }));
const jar = new Map<string, string>();
const jarApi = {
  get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
  set: (k: string, v: string) => void jar.set(k, v),
  delete: (k: string) => void jar.delete(k),
};
vi.mock("next/headers", () => ({ cookies: async () => jarApi }));

import { NextRequest } from "next/server";

import { HONEYPOT } from "@/lib/analytics/ids-people";

import { POST } from "./route";

const TOKEN = "A".repeat(43);
const LIST = { kind: "product", slug: "ranch-hat" };
const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };

function req(body: unknown, headers: Record<string, string> = own) {
  return new NextRequest("http://localhost:3100/api/notify", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}
function api(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const sent = (f: ReturnType<typeof vi.fn>) => JSON.parse(f.mock.calls[0][1].body as string) as Record<string, unknown>;

beforeEach(() => {
  jar.clear();
  revalidateTag.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/notify, who may call it", () => {
  it.each([
    ["another site", { "sec-fetch-site": "cross-site", "content-type": "application/json" }],
    ["a script with no browser headers", { "content-type": "application/json" }],
    ["an origin that is not this site", { origin: "https://evil.example", host: "localhost:3100", "content-type": "application/json" }],
    ["a form post", { "sec-fetch-site": "same-origin", "content-type": "application/x-www-form-urlencoded" }],
    ["a plain text post", { "sec-fetch-site": "same-origin", "content-type": "text/plain" }],
  ])("refuses %s with a plain 403 and calls nothing", async (_n, headers) => {
    const fetchMock = api(200, {});
    const res = await POST(req({ list: LIST, contact: "9876543210" }, headers));
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts an older browser whose Origin is this site", async () => {
    api(200, { joined: true, contact: "+91 98••• ••210", token: TOKEN });
    const res = await POST(req({ list: LIST, contact: "9876543210" }, { origin: "http://localhost:3100", host: "localhost:3100", "content-type": "application/json" }));
    expect(res.status).toBe(200);
  });

  it("refuses a body over the limit before reading it", async () => {
    const fetchMock = api(200, {});
    const res = await POST(req(JSON.stringify({ list: LIST, contact: "9".repeat(3000) })));
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/notify, answers", () => {
  it("passes the hidden field under its new name and never answers 'already'", async () => {
    const fetchMock = api(200, { joined: true, contact: "+91 98••• ••210", token: TOKEN });
    const res = await POST(req({ list: LIST, contact: "9876543210", [HONEYPOT]: "" }));
    expect(sent(fetchMock)).toMatchObject({ [HONEYPOT]: "", contact: "9876543210" });
    expect(sent(fetchMock)).not.toHaveProperty("website");
    expect(await res.json()).toEqual({ joined: true, contact: "+91 98••• ••210" });
    expect(jar.get("nv_p")).toBe(TOKEN);
  });

  it("answers a one tap join with no contact at all", async () => {
    jar.set("nv_p", TOKEN);
    api(200, { joined: true });
    const res = await POST(req({ list: LIST, contact: "" }));
    expect(await res.json()).toEqual({ joined: true });
  });

  it("sends a signed in shopper's session from its cookie, never from the page", async () => {
    const SESSION = "S".repeat(43);
    jar.set("nv_a", SESSION);
    const f = api(200, { joined: true, contact: "r•••@example.com" });
    const res = await POST(req({ list: LIST }, { ...own, "x-norave-session": "evil" }));
    expect(await res.json()).toEqual({ joined: true, contact: "r•••@example.com" });
    expect((f.mock.calls[0][1].headers as Record<string, string>)["x-norave-session"]).toBe(SESSION);
  });

  it("passes a ticked offers box only for a signup", async () => {
    const signup = api(200, { joined: true });
    await POST(req({ list: { kind: "signup", slug: "home" }, contact: "a@x.co", offers: true, offers_words: "Also offers" }));
    expect(sent(signup)).toMatchObject({ offers: true, offers_words: "Also offers" });
    const product = api(200, { joined: true });
    await POST(req({ list: LIST, contact: "a@x.co", offers: true, offers_words: "Also offers" }));
    expect(sent(product)).toMatchObject({ offers: false });
  });

  it("sends no session when signed out", async () => {
    const f = api(200, { joined: true });
    await POST(req({ list: LIST, contact: "9876543210" }));
    expect((f.mock.calls[0][1].headers as Record<string, string>)["x-norave-session"]).toBeUndefined();
  });

  it("tells a robot all is well without saying anything else", async () => {
    api(202, { joined: false });
    const res = await POST(req({ list: LIST, contact: "9876543210", [HONEYPOT]: "x" }));
    expect(await res.json()).toEqual({ joined: true });
    expect(jar.has("nv_p")).toBe(false);
  });

  it.each([
    ["product", "products"],
    ["collection", "collections"],
  ])("a closed %s list drops its cached pages now (%s)", async (kind, tag) => {
    api(409, { error: { code: "LIST_CLOSED", message: "x" } });
    const res = await POST(req({ list: { kind, slug: "ranch-hat" }, contact: "9876543210" }));
    expect(res.status).toBe(409);
    expect(revalidateTag).toHaveBeenCalledWith(tag, { expire: 0 });
  });

  it("does not drop any cache on other answers", async () => {
    api(400, { error: { code: "VALIDATION", message: "x", fields: { contact: "no" } } });
    await POST(req({ list: LIST, contact: "1" }));
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
