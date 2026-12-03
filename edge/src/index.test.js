import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import worker, { CLIENT_IP_HEADER, isBlockedPath, LIVE_GATE_HEADER, ORIGIN_HEADER, isApiPath, sessionOf } from "./index.js";

const env = {
  ORIGIN_SECRET: "s".repeat(40),
  API_ORIGIN: "https://api-123.a.run.app",
  WEB_ORIGIN: "https://web-123.a.run.app",
};

let calls;
const realFetch = globalThis.fetch;
beforeEach(() => {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response("ok", { status: 200 });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("isApiPath", () => {
  for (const [path, want] of [
    ["/v1", true],
    ["/v1/site", true],
    ["/health", true],
    ["/ready", true],
    ["/", false],
    ["/v1x", false],
    ["/hooks/v1/razorpay", true],
    ["/hooksx", false],
    ["/api/warm", false],
    ["/healthy", false],
  ]) {
    it(`${path} -> ${want}`, () => assert.equal(isApiPath(path), want));
  }
});

describe("paths only the website's server may call", () => {
  for (const path of ["/v1/events", "/v1/notify", "/v1/team-devices/check", "/v1/notify/", "/v1/events//", "/v1//notify", "/v1/./notify", "/v1/x/../notify", "/v1/%6eotify", "/v1/NOTIFY", "/v1/bag", "/v1/bag/", "/v1/bag/lines", "/v1/bag/lines/abc", "/v1/BAG/lines", "/v1//bag", "/v1/%62ag", "/v1/account", "/v1/account/me", "/v1/account/google/finish", "/v1/ACCOUNT/me", "/v1/%61ccount/status", "/v1//account/sign-out", "/v1/checkout", "/v1/checkout/pay", "/v1/addresses/abc", "/v1/orders/track", "/v1/%6frders"]) {
    it(`${path} answers 404 and never reaches the API`, async () => {
      for (const method of ["POST", "GET"]) {
        const res = await worker.fetch(new Request(`https://edge.example${path}`, { method, body: method === "POST" ? "{}" : undefined }), env);
        assert.equal(res.status, 404, `${method} ${path}`);
      }
      assert.equal(calls.length, 0);
    });
  }
  it("a query string does not get past the block", async () => {
    const res = await worker.fetch(new Request("https://edge.example/v1/notify?x=1", { method: "POST", body: "{}" }), env);
    assert.equal(res.status, 404);
    assert.equal(calls.length, 0);
  });
  it("other API paths still go through", async () => {
    for (const path of ["/v1/site", "/v1/products/x", "/v1/notifyx", "/v1/events-list", "/v1/bags", "/v1/bagx", "/v1/accounts", "/health"]) {
      const res = await worker.fetch(new Request(`https://edge.example${path}`), env);
      assert.equal(res.status, 200, path);
    }
    assert.equal(calls.length, 8);
  });
  it("isBlockedPath", () => {
    assert.equal(isBlockedPath("/v1/notify"), true);
    assert.equal(isBlockedPath("/v1/site"), false);
  });
});

describe("fetch", () => {
  it("sends API paths to the API with the secret and the visitor's address", async () => {
    const req = new Request("https://edge.example/v1/site?x=1", {
      headers: { "cf-connecting-ip": "1.2.3.4", [ORIGIN_HEADER]: "forged", [CLIENT_IP_HEADER]: "9.9.9.9" },
    });
    await worker.fetch(req, env);
    assert.equal(calls[0].url, "https://api-123.a.run.app/v1/site?x=1");
    const h = calls[0].init.headers;
    assert.equal(h.get(ORIGIN_HEADER), env.ORIGIN_SECRET);
    assert.equal(h.get(CLIENT_IP_HEADER), "1.2.3.4");
    assert.equal(h.get("x-forwarded-host"), "edge.example");
  });

  it("sends pages to the website", async () => {
    await worker.fetch(new Request("https://edge.example/api/warm"), env);
    assert.equal(calls[0].url, "https://web-123.a.run.app/api/warm");
  });

  it("passes a POST body through", async () => {
    await worker.fetch(new Request("https://edge.example/v1/x", { method: "POST", body: "{}" }), env);
    assert.equal(calls[0].init.method, "POST");
    assert.ok(calls[0].init.body);
  });

  it("rewrites redirects that point at run.app", async () => {
    globalThis.fetch = async () => new Response(null, { status: 307, headers: { location: "https://web-123.a.run.app/next?a=1" } });
    const res = await worker.fetch(new Request("https://edge.example/old"), env);
    assert.equal(res.headers.get("location"), "https://edge.example/next?a=1");
  });

  it("answers 503 until it is configured", async () => {
    const res = await worker.fetch(new Request("https://edge.example/"), {});
    assert.equal(res.status, 503);
    assert.equal(calls.length, 0);
  });
});

describe("the visitor's place", () => {
  it("comes from Cloudflare's lookup, never from what the visitor sent", async () => {
    const req = new Request("https://store.example/products/hat", { headers: { "cf-ipcity": "Faketown", "cf-region": "Nowhere", "cf-connecting-ip": "203.0.113.9" } });
    Object.defineProperty(req, "cf", { value: { city: "Sample City", region: "Sample Region" } });
    await worker.fetch(req, env);
    const sent = calls[0].init.headers;
    assert.equal(decodeURIComponent(sent.get("cf-ipcity")), "Sample City");
    assert.equal(decodeURIComponent(sent.get("cf-region")), "Sample Region");
  });

  it("carries a name with accents without failing the page", async () => {
    const req = new Request("https://store.example/", { headers: { "cf-connecting-ip": "203.0.113.9" } });
    Object.defineProperty(req, "cf", { value: { city: "São Paulo", region: "Łódź" } });
    const res = await worker.fetch(req, env);
    assert.equal(res.status, 200);
    assert.equal(decodeURIComponent(calls[0].init.headers.get("cf-ipcity")), "São Paulo");
    assert.equal(decodeURIComponent(calls[0].init.headers.get("cf-region")), "Łódź");
  });

  it("is dropped when Cloudflare has none", async () => {
    await worker.fetch(new Request("https://store.example/", { headers: { "cf-ipcity": "Faketown", "cf-region": "Nowhere" } }), env);
    const sent = calls[0].init.headers;
    assert.equal(sent.get("cf-ipcity"), null);
    assert.equal(sent.get("cf-region"), null);
  });
});

describe("one address for the store", () => {
  const live = { ...env, CANONICAL_HOST: "norave.in" };

  for (const [from, to] of [
    ["https://www.norave.in/products/hat?c=1", "https://norave.in/products/hat?c=1"],
    ["http://norave.in/lookbook", "https://norave.in/lookbook"],
    ["http://www.norave.in/", "https://norave.in/"],
  ]) {
    it(`${from} moves to ${to} for good`, async () => {
      const res = await worker.fetch(new Request(from), live);
      assert.equal(res.status, 301);
      assert.equal(res.headers.get("location"), to);
      assert.equal(calls.length, 0);
    });
  }

  it("a form sent to www keeps its method and body on the move", async () => {
    const res = await worker.fetch(new Request("https://www.norave.in/api/notify", { method: "POST", body: "x" }), live);
    assert.equal(res.status, 308);
  });

  it("norave.in on https is served as usual", async () => {
    const res = await worker.fetch(new Request("https://norave.in/"), live);
    assert.equal(res.status, 200);
    assert.equal(calls.length, 1);
  });

  it("without the setting (staging) nothing moves", async () => {
    const res = await worker.fetch(new Request("http://edge.example/"), env);
    assert.equal(res.status, 200);
  });
});

describe("an order page joining its live room (S12g-2b)", () => {
  const TOKEN = "t".repeat(43);
  const ROOM = "order-3f1c2a9e-8b7d-4c6a-9e2f-1a2b3c4d5e6f";
  const joined = [];
  const liveEnv = {
    ...env,
    LIVE_GATE: "g".repeat(40),
    LIVE: { fetch: async (req) => (joined.push(req), new Response("joined", { status: 200 })) },
  };
  const open = (path, cookie = `nv_v=1; nv_a=${TOKEN}`) =>
    worker.fetch(new Request(`https://norave.in${path}`, { headers: { upgrade: "websocket", cookie, "cf-connecting-ip": "1.2.3.4" } }), liveEnv);
  beforeEach(() => {
    joined.length = 0;
  });

  it("reads only a well formed session from the cookie", () => {
    assert.equal(sessionOf(`a=b; nv_a=${TOKEN}`), TOKEN);
    assert.equal(sessionOf(`nv_a=${TOKEN}x`), "");
    assert.equal(sessionOf("nv_ab=x"), "");
    assert.equal(sessionOf(null), "");
  });

  it("asks the API with the shopper's session, then joins the room it names, with the gate and without the cookie", async () => {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return Response.json({ room: ROOM });
    };
    const res = await open("/live?order=nrv-1001");
    assert.equal(await res.text(), "joined");
    assert.equal(calls[0].url, "https://api-123.a.run.app/v1/orders/NRV-1001/live");
    assert.equal(calls[0].init.headers["x-norave-session"], TOKEN);
    assert.equal(calls[0].init.headers[ORIGIN_HEADER], env.ORIGIN_SECRET);
    assert.equal(new URL(joined[0].url).searchParams.get("room"), ROOM);
    assert.equal(joined[0].headers.get(LIVE_GATE_HEADER), liveEnv.LIVE_GATE);
    assert.equal(joined[0].headers.get("cookie"), null);
  });

  it("joins the room of a tracking link's order with the link's key, without a session", async () => {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return Response.json({ room: ROOM });
    };
    const key = "k".repeat(40);
    const res = await open(`/live?order=NRV-1001&k=${key}`, "nv_v=1");
    assert.equal(await res.text(), "joined");
    assert.equal(calls[0].url, "https://api-123.a.run.app/v1/orders/NRV-1001/live");
    assert.equal(calls[0].init.headers["x-norave-track-key"], key);
    assert.equal(calls[0].init.headers["x-norave-session"], undefined);
    // Beside a session (a stale one, or another account's), the link's key still decides.
    await open(`/live?order=NRV-1001&k=${key}`);
    assert.equal(calls[1].init.headers["x-norave-track-key"], key);
    assert.equal(calls[1].init.headers["x-norave-session"], undefined);
    assert.equal((await open("/live?order=NRV-1001&k=short", "nv_v=1")).status, 404);
  });

  it("refuses without asking when the number or the session is missing", async () => {
    for (const [path, cookie] of [
      ["/live?order=NRV-1001", "nv_v=1"],
      ["/live?order=1001", undefined],
      ["/live", undefined],
    ]) {
      assert.equal((await open(path, cookie)).status, 404);
    }
    assert.equal(calls.length, 0);
    assert.equal(joined.length, 0);
  });

  it("refuses another shopper's order and a room it does not trust", async () => {
    for (const answer of [new Response("no", { status: 404 }), Response.json({ room: "mc" }), Response.json({})]) {
      globalThis.fetch = async () => answer;
      assert.equal((await open("/live?order=NRV-1001")).status, 404);
    }
    assert.equal(joined.length, 0);
  });

  it("is off until the room link and its gate are set", async () => {
    const res = await worker.fetch(new Request("https://norave.in/live?order=NRV-1001", { headers: { upgrade: "websocket" } }), env);
    assert.equal(res.status, 404);
  });
});
