import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";

import worker, { CLIENT_IP_HEADER, CRAWLERS, isBlockedPath, keepable, LIVE_GATE_HEADER, ORIGIN_HEADER, isApiPath, pageKey, sessionOf } from "./index.js";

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

describe("edge copies of public pages (Phase 14b)", () => {
  const page = (path, headers = {}) => new Request(`https://norave.in${path}`, { headers: { accept: "text/html", ...headers } });
  const session = `nv_a=${"a".repeat(43)}`;

  it("keeps only public pages, whole page loads, for visitors not signed in", () => {
    for (const path of ["/", "/women", "/women/shop", "/women/lookbook", "/women/journal", "/shop", "/contact", "/journal", "/collections", "/collections/hats", "/products/classic-belt", "/pages/our-story"]) {
      assert.ok(pageKey(page(path)), path);
    }
    for (const path of ["/account", "/checkout", "/orders/NRV-1", "/track", "/track/NRV-1", "/search", "/sign-in", "/s/abc", "/preview", "/v1/site", "/women/belts", "/womens"]) {
      assert.equal(pageKey(page(path)), null, path);
    }
    assert.equal(pageKey(page("/", { cookie: session })), null, "a signed in shopper");
    // A team device may be shown the new store (Phase 19a), so it never gets or leaves the shoppers' copy.
    assert.equal(pageKey(page("/shop", { cookie: "nv_c=all; nv_t=Simran%20phone.abcdefghijklmnopqrstuvwxyz" })), null, "a team device");
    assert.ok(pageKey(page("/shop", { cookie: "nv_c=all; xnv_t=1" })), "a cookie that only ends in nv_t is not the mark");
    assert.equal(pageKey(page("/", { rsc: "1" })), null, "Next's in page data");
    assert.equal(pageKey(page("/", { "next-router-prefetch": "1" })), null, "a prefetch");
    assert.equal(pageKey(page("/", { "sec-purpose": "prefetch" })), null, "a browser prefetch");
    assert.equal(pageKey(new Request("https://norave.in/", { headers: { accept: "*/*" } })), null, "not a page load");
    assert.equal(pageKey(new Request("https://norave.in/", { method: "POST", headers: { accept: "text/html" } })), null);
    assert.equal(pageKey(page("/shop?code=SAVE10")), null, "a redeem code link reaches the website");
    assert.equal(pageKey(page("/shop?_rsc=x")), null);
  });

  it("lets the website send someone who picked the women's side to hers, only from outside and only from the front page", () => {
    const back = { cookie: "nv_c=all; norave-side=women", "sec-fetch-site": "none" };
    assert.equal(pageKey(page("/", back)), null, "typed in");
    assert.equal(pageKey(page("/", { ...back, "sec-fetch-site": "cross-site" })), null, "from Instagram");
    assert.ok(pageKey(page("/", { ...back, "sec-fetch-site": "same-origin" })), "a tap on Men inside the store");
    assert.ok(pageKey(page("/", { ...back, cookie: "norave-side=men" })), "picked Men");
    assert.ok(pageKey(page("/shop", back)), "any other page");
  });

  it("one copy for every Instagram visitor, filters kept apart", () => {
    const a = pageKey(page("/collections/hats?utm_source=ig&igsh=abc123"));
    const b = pageKey(page("/collections/hats?fbclid=zz"));
    assert.equal(a.url, "https://norave.in/collections/hats");
    assert.equal(b.url, a.url);
    assert.equal(pageKey(page("/collections/hats?size=M&sort=new")).url, "https://norave.in/collections/hats?size=M&sort=new");
    assert.equal(pageKey(page("/collections/hats?sort=new&size=M")).url, "https://norave.in/collections/hats?size=M&sort=new");
  });

  it("keeps only whole pages that set no cookie", () => {
    const html = { "content-type": "text/html; charset=utf-8" };
    assert.ok(keepable(new Response("<html>", { status: 200, headers: html })));
    assert.ok(!keepable(new Response("<html>", { status: 200, headers: { ...html, "set-cookie": "nv_v=1" } })));
    assert.ok(!keepable(new Response("<html>", { status: 404, headers: html })));
    assert.ok(!keepable(new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
  });

  it("sends crawlers to the website, which puts the page's facts in the head for them, and never a shopper's in app browser", () => {
    const as = (ua) => pageKey(page("/products/belt", { "user-agent": ua }));
    for (const ua of [
      "Pinterest/0.2 (+https://www.pinterest.com/bot.html)",
      "Mozilla/5.0 (compatible; Pinterestbot/1.0; +https://www.pinterest.com/bot.html)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "facebookexternalhit/1.1",
    ]) assert.equal(as(ua), null, ua);
    assert.ok(as("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 [Pinterest/iOS]"));
    assert.ok(as("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Instagram 400.0"));
  });

  it("knows the same crawlers as the website", () => {
    const config = readFileSync(new URL("../../frontend/next.config.ts", import.meta.url), "utf8");
    assert.ok(config.includes(String(CRAWLERS)), "next.config.ts htmlLimitedBots and CRAWLERS must be the same list");
  });

  it("answers the second visitor from the copy, the browser never keeping it", async () => {
    const store = new Map();
    globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => void store.set(r.url, res) } };
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response("<html>home</html>", { status: 200, headers: { "content-type": "text/html", "cache-control": "private, no-store" } });
    };
    const waits = [];
    const ctx = { waitUntil: (p) => waits.push(p) };
    try {
      const first = await worker.fetch(page("/?igsh=1"), env, ctx);
      await Promise.all(waits);
      assert.equal(first.headers.get("x-norave-edge"), "miss");
      const second = await worker.fetch(page("/"), env, ctx);
      assert.equal(second.headers.get("x-norave-edge"), "hit");
      assert.equal(await second.text(), "<html>home</html>");
      assert.equal(calls.length, 1, "the servers answered once");
      assert.match(second.headers.get("cache-control"), /no-store/);
      assert.equal(second.headers.get("x-content-type-options"), "nosniff");
      const signedIn = await worker.fetch(page("/", { cookie: session }), env, ctx);
      assert.equal(signedIn.headers.get("x-norave-edge"), null);
      assert.equal(calls.length, 2, "a signed in shopper always reaches the servers");
    } finally {
      delete globalThis.caches;
    }
  });

  it("puts the safety headers on every answer, the site's files included", async () => {
    const res = await worker.fetch(new Request("https://norave.in/_next/static/chunks/a.js"), env);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.match(res.headers.get("strict-transport-security"), /max-age=/);
  });
});

describe("closed at the edge", () => {
  const closed = { ...env, CLOSED: "on" };
  const get = (path, init) => worker.fetch(new Request(`https://norave.in${path}`, { headers: { accept: "text/html" }, ...init }), closed, {});
  const jsonLd = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);

  it("answers every other page with Opening soon, kept out of search, and never calls the servers", async () => {
    for (const path of ["/products/belt", "/checkout", "/api/warm", "/shop?utm_source=instagram"]) {
      const res = await get(path);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(res.headers.get("x-robots-tag"), "noindex");
      const html = await res.text();
      assert.match(html, /<meta name="robots" content="noindex">/);
      assert.match(html, /NORAVÉ/);
      assert.match(html, /The doors open as the year turns/);
      assert.doesNotMatch(html, /application\/ld\+json/);
    }
    assert.equal(calls.length, 0);
  });

  it("lets search engines list the home page, under the name NORAVÉ", async () => {
    for (const path of ["/", "/?utm_source=instagram"]) {
      const res = await get(path);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-robots-tag"), null);
      const html = await res.text();
      assert.doesNotMatch(html, /noindex/);
      assert.match(html, /<title>NORAVÉ · The House of Western Couture<\/title>/);
      assert.equal(html.match(/rel="canonical"/g).length, 1);
      assert.match(html, /<link rel="canonical" href="https:\/\/norave.in\/">/);
      assert.match(html, /<meta property="og:image" content="https:\/\/norave.in\/apple-icon.png">/);
      assert.match(html, /The doors open as the year turns/);
      const [org, site] = jsonLd(html)["@graph"];
      assert.equal(org["@type"], "Organization");
      assert.equal(org.name, "NORAVÉ");
      // The same other names the store's own home data gives (frontend json-ld.test.ts, brandAlternates).
      assert.deepEqual(org.alternateName, ["NORAVE", "Norave"]);
      assert.equal(org.url, "https://norave.in/");
      assert.equal(org.logo, "https://norave.in/apple-icon.png");
      assert.deepEqual(org.sameAs, ["https://www.instagram.com/norave.india/"]);
      assert.equal(site["@type"], "WebSite");
      assert.equal(site.name, "NORAVÉ");
      assert.deepEqual(site.publisher, { "@id": org["@id"] });
    }
    assert.equal(calls.length, 0);
  });

  it("answers a HEAD with no body", async () => {
    for (const path of ["/", "/shop", "/sitemap.xml"]) {
      const res = await get(path, { method: "HEAD" });
      assert.equal(res.status, 200);
      assert.equal(await res.text(), "");
    }
  });

  it("answers a sitemap with the home page alone", async () => {
    const res = await get("/sitemap.xml");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^application\/xml/);
    const xml = await res.text();
    assert.equal(xml.match(/<loc>/g).length, 1);
    assert.match(xml, /<loc>https:\/\/norave.in\/<\/loc>/);
    assert.equal(calls.length, 0);
  });

  it("passes the files that need no database to the website: robots rules, the IndexNow key and the icons", async () => {
    for (const path of ["/robots.txt", "/indexnow.txt", "/apple-icon.png", "/icon.svg", "/favicon.ico"]) await get(path);
    assert.deepEqual(calls.map((c) => [new URL(c.url).origin, new URL(c.url).pathname]), [
      [env.WEB_ORIGIN, "/robots.txt"],
      [env.WEB_ORIGIN, "/indexnow.txt"],
      [env.WEB_ORIGIN, "/apple-icon.png"],
      [env.WEB_ORIGIN, "/icon.svg"],
      [env.WEB_ORIGIN, "/favicon.ico"],
    ]);
  });

  it("still lets payment messages and health checks reach the API", async () => {
    await worker.fetch(new Request("https://norave.in/hooks/v1/razorpay", { method: "POST", body: "{}" }), closed, {});
    await worker.fetch(new Request("https://norave.in/health"), closed, {});
    assert.deepEqual(calls.map((c) => new URL(c.url).pathname), ["/hooks/v1/razorpay", "/health"]);
  });

  it("is open when CLOSED is anything but on", async () => {
    await worker.fetch(new Request("https://norave.in/", { headers: { accept: "text/html" } }), { ...env, CLOSED: "" }, {});
    await worker.fetch(new Request("https://norave.in/sitemap.xml"), { ...env, CLOSED: "" }, {});
    assert.equal(calls.length, 2);
  });
});
