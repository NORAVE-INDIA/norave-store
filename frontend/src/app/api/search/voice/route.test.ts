import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "./route";

const own = { "sec-fetch-site": "same-origin", "content-type": "multipart/form-data; boundary=x" };
const post = (body: BodyInit, headers: Record<string, string> = own) =>
  new NextRequest("http://localhost:3100/api/search/voice", { method: "POST", headers, body });
const api = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))));

afterEach(() => vi.unstubAllGlobals());

describe("POST /api/search/voice", () => {
  it("refuses another site, and never reaches the store API", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const res = await POST(post("--x--", { "sec-fetch-site": "cross-site", "content-type": own["content-type"] }));
    expect(res.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a recording that is not a form, or too long", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await POST(post("{}", { ...own, "content-type": "application/json" }))).status).toBe(415);
    expect((await POST(post(new Uint8Array(900 * 1024 + 1)))).status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("passes the recording on as it came and gives back the words", async () => {
    api(200, { text: "brown felt hat" });
    const res = await POST(post("--x\r\n--x--"));
    expect(await res.json()).toEqual({ text: "brown felt hat" });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toMatch(/\/v1\/search\/voice$/);
    expect((init.headers as Record<string, string>)["content-type"]).toBe(own["content-type"]);
  });

  it("passes the store API's own refusal through, and a lost store API asks to try again", async () => {
    api(503, { error: { code: "VOICE_OFF", message: "Voice search is resting just now. Please type your search." } });
    const off = await POST(post("--x--"));
    expect(off.status).toBe(503);
    expect((await off.json()).error.code).toBe("VOICE_OFF");

    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("down"))));
    const down = await POST(post("--x--"));
    expect(down.status).toBe(503);
    expect((await down.json()).error.code).toBe("UNAVAILABLE");
  });
});

describe("GET /api/search/voice", () => {
  it("is on only when the store API says so", async () => {
    api(200, { ready: true });
    expect(await (await GET(new NextRequest("http://localhost:3100/api/search/voice"))).json()).toEqual({ ready: true });
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("down"))));
    expect(await (await GET(new NextRequest("http://localhost:3100/api/search/voice"))).json()).toEqual({ ready: false });
  });
});
