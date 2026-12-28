import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  // Any call to the API for a redirect or missing page lookup is recorded, then answered as "nothing special".
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ redirects: [{ from: "/preview", to: "/elsewhere" }] }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ORIGIN_SECRET", "s3cret");
  vi.stubEnv("APP_ENV", "production");
});
afterEach(() => vi.unstubAllEnvs());

async function run(path: string, origin: string | null = "s3cret", method = "GET") {
  const { proxy } = await import("./proxy");
  const headers = new Headers();
  if (origin) headers.set("x-norave-origin", origin);
  return proxy(new NextRequest(new URL(path, "https://store.example"), { headers, method }));
}

describe("proxy and /preview", () => {
  it("lets /preview through with no redirect and no API lookup, even when a redirect is published for it", async () => {
    for (const path of ["/preview", "/preview?t=v1.k1.a.b", "/preview/"]) {
      const res = await run(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sets no-store, noindex and no-referrer on the preview", async () => {
    const res = await run("/preview?t=x");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("keeps the origin lock first: without the secret the preview is refused", async () => {
    const res = await run("/preview?t=x", null);
    expect(res.status).toBe(403);
    expect(res.headers.get("x-robots-tag")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("a wrong secret is refused too", async () => {
    expect((await run("/preview", "nope")).status).toBe(403);
  });

  it("does not treat a similar public path as the preview", async () => {
    const res = await run("/previews");
    expect(res.headers.get("x-robots-tag")).toBeNull();
    expect(fetchMock).toHaveBeenCalled(); // public paths still ask for redirects
  });

  it("public pages do not get the private headers", async () => {
    const res = await run("/contact");
    expect(res.headers.get("cache-control")).not.toBe("private, no-store");
    expect(res.headers.get("referrer-policy")).toBeNull();
  });
});

describe("proxy and the renovation demo", () => {
  it("is a missing page on the live store, the overview and every file in it", async () => {
    for (const path of ["/renovation", "/renovation/index.html", "/renovation/img/a.jpg"]) {
      const res = await run(path);
      expect(res.headers.get("x-middleware-rewrite")).toBe("https://store.example/page-not-found");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("on staging sends the bare address to the overview and serves the files, never indexed", async () => {
    vi.stubEnv("APP_ENV", "staging");
    const bare = await run("/renovation");
    expect(bare.status).toBe(307);
    expect(new URL(bare.headers.get("location") ?? "").pathname).toBe("/renovation/index.html");
    const file = await run("/renovation/10-keynote.html");
    expect(file.status).toBe(200);
    expect(file.headers.get("x-middleware-rewrite")).toBeNull();
    expect(file.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("keeps the origin lock first and leaves a similar public path alone", async () => {
    vi.stubEnv("APP_ENV", "staging");
    expect((await run("/renovation/index.html", null)).status).toBe(403);
    expect((await run("/renovations")).headers.get("x-robots-tag")).toBeNull();
  });
});

describe("proxy and the shopper's allowance", () => {
  async function ask(extra: Record<string, string>) {
    const { proxy } = await import("./proxy");
    const headers = new Headers({ "x-norave-origin": "s3cret", "x-norave-client-ip": "203.0.113.9", ...extra });
    await proxy(new NextRequest(new URL("/products/ranch-hat", "https://store.example"), { headers }));
    const lookup = fetchMock.mock.calls.find(([url]) => String(url).includes("/v1/products/"));
    return (lookup?.[1]?.headers ?? {}) as Record<string, string>;
  }

  it("asks for an opened page with the shopper's address", async () => {
    expect((await ask({}))["x-norave-client-ip"]).toBe("203.0.113.9");
  });

  const prefetches: Record<string, string>[] = [{ "next-router-prefetch": "1" }, { "sec-purpose": "prefetch" }, { purpose: "prefetch" }];
  it.each(prefetches)("asks for a link loaded ahead of a tap without it (%o)", async (h) => {
    expect((await ask(h))["x-norave-client-ip"]).toBeUndefined();
  });
});

describe("proxy and the store design switch (Phase 19a)", () => {
  const TEAM = "nv_t=Simran%20phone.abcdefghijklmnopqrstuvwxyz012345";

  /** The API's answers: the published site with this design, and the team check's answer. */
  function api(design: string, team: number | "down" = 204) {
    fetchMock.mockImplementation(async (url: URL | string) => {
      const path = new URL(String(url)).pathname;
      if (path === "/v1/site") return new Response(JSON.stringify({ redirects: [], design }), { status: 200 });
      if (path === "/v1/team-devices/check") {
        if (team === "down") throw new TypeError("fetch failed");
        return new Response(null, { status: team });
      }
      return new Response("{}", { status: 200 });
    });
  }

  async function visit(path: string, cookie = "") {
    const { proxy } = await import("./proxy");
    const headers = new Headers({ "x-norave-origin": "s3cret" });
    if (cookie) headers.set("cookie", cookie);
    return proxy(new NextRequest(new URL(path, "https://store.example"), { headers }));
  }

  const rewrite = (res: Response) => res.headers.get("x-middleware-rewrite");
  const teamChecks = () => fetchMock.mock.calls.filter(([url]) => String(url).includes("/v1/team-devices/check"));

  // Each test starts with an empty half minute site copy and an empty team list.
  beforeEach(() => vi.resetModules());

  it("current: everyone, team devices included, sees today's store and no team check is made", async () => {
    api("current");
    expect(rewrite(await visit("/shop", TEAM))).toBeNull();
    expect(teamChecks()).toHaveLength(0);
  });

  it("an old site with no design, or one this store does not know, is today's store", async () => {
    for (const design of ["", "v3"]) {
      vi.resetModules();
      api(design);
      expect(rewrite(await visit("/shop", TEAM))).toBeNull();
    }
  });

  it("waits for an API that is waking up, so the first visitor after a quiet spell sees the design that is on", async () => {
    const WAKES_IN = 6000; // seen on staging, 26 Dec 2026: today's store was shown, and kept for everyone for a minute
    const patience = new WeakMap<AbortSignal, number>();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const { signal } = new AbortController();
      patience.set(signal, ms);
      return signal;
    });
    fetchMock.mockImplementation(async (_url: URL | string, init?: RequestInit) => {
      if ((patience.get(init!.signal!) ?? 0) < WAKES_IN) throw new DOMException("timed out", "TimeoutError");
      return new Response(JSON.stringify({ redirects: [{ from: "/old", to: "/shop" }], design: "everyone" }), { status: 200 });
    });
    expect((await visit("/old")).headers.get("location")).toBe("https://store.example/shop");
    expect(rewrite(await visit("/"))).toBe("https://store.example/v2");
    timeout.mockRestore();
  });

  it("an API that never answers shows the new store's own pause page, never today's store", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(rewrite(await visit("/"))).toBe("https://store.example/v2");
  });

  it("an outage later on keeps the design that was last answered", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    api("current");
    expect(rewrite(await visit("/"))).toBeNull();
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    vi.setSystemTime(Date.now() + 60_000);
    expect(rewrite(await visit("/"))).toBeNull();
    vi.useRealTimers();
  });

  it("everyone: every page moves to the new screens on the same address, its query kept", async () => {
    api("everyone");
    expect(rewrite(await visit("/shop?sort=price"))).toBe("https://store.example/v2/shop?sort=price");
    expect(rewrite(await visit("/"))).toBe("https://store.example/v2");
    expect(rewrite(await visit("/products/ranch-hat"))).toBe("https://store.example/v2/products/ranch-hat");
    expect(teamChecks()).toHaveLength(0);
  });

  it("a missing page is the real 404 page, marked for the new store's frame only for a visitor who sees it", async () => {
    const mark = (res: Response) => res.headers.get("x-middleware-request-x-norave-v2");
    const gone = (design: string) =>
      fetchMock.mockImplementation(async (url: URL | string) => {
        const path = new URL(String(url)).pathname;
        if (path === "/v1/site") return new Response(JSON.stringify({ redirects: [], design }), { status: 200 });
        return new Response("{}", { status: path === "/v1/products/gone" ? 404 : 200 });
      });
    gone("everyone");
    const missing = await visit("/products/gone");
    expect(rewrite(missing)).toBe("https://store.example/page-not-found");
    expect(mark(missing)).toBe("s3cret");
    // An address with no page goes to the new screens marked, so it ends at the same 404 page in the new frame.
    expect(mark(await visit("/shop"))).toBe("s3cret");
    vi.resetModules();
    gone("current");
    const today = await visit("/products/gone");
    expect(rewrite(today)).toBe("https://store.example/page-not-found");
    expect(mark(today)).toBeNull();
  });

  it("team: a device with a good mark sees the new screens, checked once and then remembered", async () => {
    api("team");
    expect(rewrite(await visit("/shop", TEAM))).toBe("https://store.example/v2/shop");
    expect(rewrite(await visit("/collections/hats", TEAM))).toBe("https://store.example/v2/collections/hats");
    expect(teamChecks()).toHaveLength(1);
    const [, init] = teamChecks()[0];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ label: "Simran phone", sig: "abcdefghijklmnopqrstuvwxyz012345" });
  });

  it("team: a shopper with no mark sees today's store and costs no check", async () => {
    api("team");
    expect(rewrite(await visit("/shop"))).toBeNull();
    expect(rewrite(await visit("/shop", "nv_t=not-a-mark"))).toBeNull();
    expect(teamChecks()).toHaveLength(0);
  });

  it("team: a mark the API refuses, or a check that cannot be made, shows today's store", async () => {
    api("team", 403);
    expect(rewrite(await visit("/shop", TEAM))).toBeNull();
    vi.resetModules();
    api("team", "down");
    expect(rewrite(await visit("/shop", TEAM))).toBeNull();
  });

  it("a check that could not be made is asked again on the next page, never remembered", async () => {
    api("team", 503);
    await visit("/shop", TEAM);
    await visit("/shop", TEAM);
    expect(teamChecks()).toHaveLength(2);
  });

  it("the new screens' own addresses are page not found for everyone, in any spelling", async () => {
    api("everyone");
    for (const path of ["/v2", "/v2/shop", "/V2/shop", "/%76%32/shop", "https://store.example//v2/shop"]) {
      expect(rewrite(await visit(path, TEAM)), path).toBe("https://store.example/page-not-found");
    }
    expect(rewrite(await visit("/v2shop"))).toBe("https://store.example/v2/v2shop");
  });

  it("on this computer, STORE_DESIGN shows the new store before Mission Control's switch; never on staging or live", async () => {
    api("current");
    vi.stubEnv("STORE_DESIGN", "everyone");
    expect(rewrite(await visit("/shop"))).toBeNull(); // NODE_ENV is "test" here, as on any server that is not next dev
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "development");
    expect(rewrite(await visit("/shop"))).toBe("https://store.example/v2/shop");
    vi.resetModules();
    vi.stubEnv("STORE_DESIGN", "anything");
    expect(rewrite(await visit("/shop"))).toBeNull();
    // A staging or live server runs as production: the setting is ignored even when it is there by mistake.
    vi.resetModules();
    vi.stubEnv("STORE_DESIGN", "everyone");
    vi.stubEnv("NODE_ENV", "production");
    expect(rewrite(await visit("/shop"))).toBeNull();
  });

  it("files, the API routes, sign in and the preview never move", async () => {
    api("everyone");
    for (const path of ["/api/bag", "/media/a.jpg", "/robots.txt", "/feeds/google.xml", "/auth/google", "/preview?t=x"]) {
      expect(rewrite(await visit(path)), path).toBeNull();
    }
  });
});

describe("proxy and the women's side", () => {
  const TEAM = "nv_t=Simran%20phone.abcdefghijklmnopqrstuvwxyz012345";
  const OUTSIDE = { "sec-fetch-site": "none", "sec-fetch-dest": "document" };

  function api(state: unknown, { design = "everyone", team = 204 }: { design?: string; team?: number } = {}) {
    fetchMock.mockImplementation(async (url: URL | string) => {
      const path = new URL(String(url)).pathname;
      if (path === "/v1/site") return new Response(JSON.stringify({ redirects: [], design, women: state && { state } }), { status: 200 });
      if (path === "/v1/team-devices/check") return new Response(null, { status: team });
      return new Response("{}", { status: 200 });
    });
  }
  async function visit(path: string, cookie = "", more: Record<string, string> = {}) {
    const { proxy } = await import("./proxy");
    return proxy(new NextRequest(new URL(path, "https://store.example"), { headers: new Headers({ "x-norave-origin": "s3cret", ...(cookie && { cookie }), ...more }) }));
  }
  const rewrite = (res: Response) => res.headers.get("x-middleware-rewrite");
  const movedTo = (res: Response) => res.headers.get("location");
  beforeEach(() => vi.resetModules());

  it("open to everyone: her pages answer under their own addresses", async () => {
    api("everyone");
    expect(rewrite(await visit("/women"))).toBe("https://store.example/v2/women");
    expect(rewrite(await visit("/women/shop?sort=price_asc"))).toBe("https://store.example/v2/women/shop?sort=price_asc");
    expect(rewrite(await visit("/womens-hats"))).toBe("https://store.example/v2/womens-hats"); // no page of hers
  });

  it("closed, unknown or never saved: her addresses lead to the front page for now, never an error, never kept", async () => {
    for (const state of ["off", "soon", undefined]) {
      vi.resetModules();
      api(state);
      const res = await visit("/women/shop?utm_source=instagram");
      expect([res.status, movedTo(res), res.headers.get("cache-control")]).toEqual([307, "https://store.example/?utm_source=instagram", "no-store"]);
    }
  });

  it("closed: someone who picked Women is never bounced between the two front pages", async () => {
    api("off");
    expect(rewrite(await visit("/", "norave-side=women", OUTSIDE))).toBe("https://store.example/v2");
  });

  it("someone who picked Women comes back from outside to hers; a tap on Men, or a browser that does not say, stays", async () => {
    api("everyone");
    expect(movedTo(await visit("/?utm_source=ig", "norave-side=women", OUTSIDE))).toBe("https://store.example/women?utm_source=ig");
    expect(movedTo(await visit("/", "norave-side=women", { ...OUTSIDE, "sec-fetch-site": "cross-site" }))).toBe("https://store.example/women");
    for (const stays of [{ ...OUTSIDE, "sec-fetch-site": "same-origin" }, { "sec-fetch-site": "none", "sec-fetch-dest": "empty" }, {}]) expect(movedTo(await visit("/", "norave-side=women", stays))).toBeNull();
    expect(movedTo(await visit("/", "norave-side=men", OUTSIDE))).toBeNull();
    expect(movedTo(await visit("/shop", "norave-side=women", OUTSIDE))).toBeNull();
  });

  it("team only: a team device opens it and is told so once; a shopper is led home", async () => {
    api("team");
    const mine = await visit("/women", TEAM);
    expect(rewrite(mine)).toBe("https://store.example/v2/women");
    expect(mine.cookies.get("norave-side-team")?.value).toBe("1");
    expect((await visit("/", `${TEAM}; norave-side-team=1`)).headers.has("set-cookie")).toBe(false);
    // The mark by itself opens nothing.
    expect(movedTo(await visit("/women", "norave-side-team=1"))).toBe("https://store.example/");
    expect((await visit("/")).headers.has("set-cookie")).toBe(false);
  });

  it("needs the new store: with today's store on, her side is not there", async () => {
    api("everyone", { design: "current" });
    expect(movedTo(await visit("/women"))).toBe("https://store.example/");
  });
});

describe("proxy and links with a redeem code (Phase 7)", () => {
  it("keeps the code and lands on the same address without it, never kept in a cache or a referrer", async () => {
    const res = await run("/collections/hats?code=welcome10&utm_source=ig");
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location") ?? "");
    expect(to.pathname).toBe("/collections/hats");
    expect(to.searchParams.get("code")).toBeNull();
    expect(to.searchParams.get("utm_source")).toBe("ig");
    expect(res.cookies.get("nv_redeem")?.value).toBe("WELCOME10");
    expect(res.cookies.get("nv_redeem")?.httpOnly).toBe(true);
    // The readable mark beside it, so the product page asks for the code's prices only while one is held.
    expect(res.cookies.get("nv_rm")?.value).toBe("1");
    expect(res.cookies.get("nv_rm")?.httpOnly).toBe(false);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves Google's sign in return alone: its ?code= is never a redeem code", async () => {
    const res = await run("/auth/google/callback?code=4%2F0AbCdEf&state=xyz");
    expect(res.status).not.toBe(307);
    expect(res.cookies.get("nv_redeem")).toBeUndefined();
  });

  it("never sends a code link to another site", async () => {
    for (const path of ["https://store.example//evil.example/?code=WELCOME10", "https://store.example/%5Cevil.example/?code=WELCOME10"]) {
      const res = await run(path);
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get("location") ?? "").host).toBe("store.example");
    }
  });

  it("drops a code that cannot be one without keeping anything", async () => {
    const res = await run("/?code=%3Cscript%3E");
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location") ?? "").search).toBe("");
    expect(res.cookies.get("nv_redeem")).toBeUndefined();
    expect(res.cookies.get("nv_rm")).toBeUndefined();
  });
});

describe("proxy and the name gate (onboarding O1)", () => {
  const TOKEN = "a".repeat(43);
  async function signedIn(path: string, token = TOKEN) {
    const { proxy } = await import("./proxy");
    const headers = new Headers({ "x-norave-origin": "s3cret", cookie: `nv_a=${token}` });
    return proxy(new NextRequest(new URL(path, "https://store.example"), { headers }));
  }
  // The API answers the account (needs_name as given) for /v1/account/me and nothing special for the rest.
  function account(needsName: boolean | null) {
    fetchMock.mockImplementation(async (url: URL | string) => {
      const u = String(url);
      if (u.includes("/v1/account/me")) return needsName === null ? new Response("{}", { status: 401 }) : new Response(JSON.stringify({ needs_name: needsName }), { status: 200 });
      return new Response(JSON.stringify({ redirects: [] }), { status: 200 });
    });
  }
  beforeEach(async () => (await import("@/lib/name-gate")).forgetNamed());

  it("sends an account without a name to the welcome, keeping where it was going", async () => {
    account(true);
    const res = await signedIn("/products/black-hat?colour=black");
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location") ?? "");
    expect(to.pathname).toBe("/account/welcome");
    expect(to.searchParams.get("next")).toBe("/products/black-hat?colour=black");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const sent = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/account/me"));
    expect(sent?.[1]?.headers["x-norave-session"]).toBe(TOKEN);
  });

  it("the home page and checkout are no way round it", async () => {
    account(true);
    expect(new URL((await signedIn("/")).headers.get("location") ?? "").pathname + "?").toBe("/account/welcome?");
    expect((await signedIn("/checkout")).status).toBe(307);
    expect((await signedIn("/account")).status).toBe(307);
  });

  it("lets the welcome, sign in, reading pages and the store's own files through", async () => {
    account(true);
    for (const path of ["/account/welcome", "/account/welcome?next=/shop", "/sign-in", "/pages/privacy", "/api/account", "/auth/google/callback", "/avatars/hat.webp"]) {
      expect((await signedIn(path)).headers.get("location"), path).toBeNull();
    }
  });

  it("opens every page for an account with a name, and asks only once", async () => {
    account(false);
    for (const path of ["/", "/shop", "/checkout"]) expect((await signedIn(path)).headers.get("location")).toBeNull();
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/v1/account/me"))).toHaveLength(1);
  });

  it("asks once about a session the store has ended, not on every page", async () => {
    account(null);
    for (const path of ["/", "/shop", "/collections/hats"]) expect((await signedIn(path)).headers.get("location")).toBeNull();
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/v1/account/me"))).toHaveLength(1);
  });

  it("never blocks when signed out, with no session, or when the API cannot answer", async () => {
    account(null);
    expect((await signedIn("/shop")).headers.get("location")).toBeNull();
    fetchMock.mockRejectedValue(new Error("down"));
    expect((await signedIn("/shop", "b".repeat(43))).headers.get("location")).toBeNull();
    expect((await signedIn("/shop", "not-a-token")).headers.get("location")).toBeNull();
    expect((await run("/shop")).headers.get("location")).toBeNull();
  });
});
