import { describe, expect, it } from "vitest";

import { isJson, isSameSite, readLimited } from "./request-guards";

const h = (init: Record<string, string>) => new Headers(init);

describe("isSameSite", () => {
  it.each([
    ["same-origin", { "sec-fetch-site": "same-origin" }, true],
    ["cross-site", { "sec-fetch-site": "cross-site" }, false],
    ["same-site (another subdomain)", { "sec-fetch-site": "same-site" }, false],
    ["none (typed address)", { "sec-fetch-site": "none" }, false],
    ["cross-site even with a matching origin", { "sec-fetch-site": "cross-site", origin: "https://norave.example", host: "norave.example" }, false],
    ["no fetch site, origin matches host", { origin: "https://norave.example", host: "norave.example" }, true],
    ["no fetch site, origin matches forwarded host", { origin: "https://norave.example", host: "web.run.app", "x-forwarded-host": "norave.example" }, true],
    ["no fetch site, other origin", { origin: "https://evil.example", host: "norave.example" }, false],
    ["no fetch site, no origin", { host: "norave.example" }, false],
    ["nothing at all", {}, false],
    ["a broken origin", { origin: "not a url", host: "norave.example" }, false],
  ])("%s", (_name, headers, want) => {
    expect(isSameSite(h(headers))).toBe(want);
  });
});

describe("isJson", () => {
  it.each([
    ["application/json", true],
    ["application/json; charset=utf-8", true],
    ["Application/JSON", true],
    ["text/plain", false],
    ["application/x-www-form-urlencoded", false],
    ["application/jsonp", false],
    ["", false],
  ])("%s", (type, want) => {
    expect(isJson(h(type ? { "content-type": type } : {}))).toBe(want);
  });
});

describe("readLimited", () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request("https://x.example/api", { method: "POST", body, headers });

  it("reads a small body", async () => {
    expect(await readLimited(post('{"a":1}'), 100)).toBe('{"a":1}');
  });
  it("reads an empty body", async () => {
    expect(await readLimited(new Request("https://x.example/api", { method: "POST" }), 100)).toBe("");
  });
  it("refuses at once when the announced length is over", async () => {
    // A body that would never end: only the announced length can refuse it without reading.
    const stream = new ReadableStream({ pull: () => new Promise(() => undefined) });
    const req = new Request("https://x.example/api", { method: "POST", body: stream, headers: { "content-length": "5000" }, duplex: "half" } as RequestInit);
    expect(await readLimited(req, 100)).toBeNull();
  });
  it("stops reading a stream that passes the limit and never asks for more", async () => {
    let pulls = 0;
    const stream = new ReadableStream({
      pull(c) {
        pulls += 1;
        c.enqueue(new Uint8Array(40));
        if (pulls > 1000) c.close();
      },
    });
    const req = new Request("https://x.example/api", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect(await readLimited(req, 100)).toBeNull();
    expect(pulls).toBeLessThan(10);
  });
  it("counts bytes, not characters", async () => {
    expect(await readLimited(post("é".repeat(60)), 100)).toBeNull();
    expect(await readLimited(post("é".repeat(50)), 100)).toBe("é".repeat(50));
  });
});
