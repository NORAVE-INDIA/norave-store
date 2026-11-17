import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const jarApi = {
  get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
  set: (k: string, v: string) => void jar.set(k, v),
  delete: (k: string | { name: string }) => void jar.delete(typeof k === "string" ? k : k.name),
};
vi.mock("next/headers", () => ({ cookies: async () => jarApi, headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));

import { NextRequest } from "next/server";

import { GET as start } from "../../auth/google/route";
import { DELETE, PATCH } from "./route";
import { POST as signOut } from "./sign-out/route";

const TOKEN = "T".repeat(43);
const VISIT = "cccccccc-0000-4000-8000-000000000001";
const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = own) {
  return new NextRequest(`http://localhost:3100${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
function api(status: number, body: unknown) {
  const f = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
}
const sent = (f: ReturnType<typeof vi.fn>) => ({
  headers: f.mock.calls[0][1].headers as Record<string, string>,
  body: JSON.parse(f.mock.calls[0][1].body as string) as Record<string, unknown>,
});

beforeEach(() => {
  jar.clear();
  jar.set("nv_a", TOKEN);
  jar.set("nv_ah", "1");
  jar.set("nv_s", VISIT);
});
afterEach(() => vi.unstubAllGlobals());

describe("/api/account", () => {
  it("changes the name with the session from the cookie, and sends only the fields the store takes", async () => {
    const f = api(200, { name: "A", email: "a@x.co", batch_emails: false, signed_up_at: null });
    const res = await PATCH(req("PATCH", "/api/account", { name: "A" }));
    expect(res.status).toBe(200);
    expect(sent(f).headers["x-norave-session"]).toBe(TOKEN);
    expect(sent(f).body).toEqual({ name: "A" });
  });

  it("refuses a change from another site before asking the store", async () => {
    const f = api(200, {});
    const res = await PATCH(req("PATCH", "/api/account", { name: "A" }, { "sec-fetch-site": "cross-site", "content-type": "application/json" }));
    expect(res.status).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });

  it("deletes with the visit, then forgets the account here", async () => {
    const f = api(200, { deleted: true });
    const res = await DELETE(req("DELETE", "/api/account", { email: "a@x.co" }));
    expect(res.status).toBe(200);
    expect(sent(f).body).toEqual({ email: "a@x.co", visit: VISIT });
    expect(jar.has("nv_a")).toBe(false);
    expect(jar.has("nv_ah")).toBe(false);
  });

  it("keeps the account when the store refuses the delete", async () => {
    api(422, { error: { code: "WRONG_EMAIL", message: "That is not this account's email." } });
    const res = await DELETE(req("DELETE", "/api/account", { email: "b@x.co" }));
    expect(res.status).toBe(422);
    expect(jar.get("nv_a")).toBe(TOKEN);
  });
});

describe("/api/account/sign-out", () => {
  it("forgets this browser even when the store did not answer", async () => {
    api(503, { error: { code: "UNAVAILABLE", message: "x" } });
    const res = await signOut(req("POST", "/api/account/sign-out", {}));
    expect(res.status).toBe(200);
    expect(jar.has("nv_a")).toBe(false);
  });

  it("keeps this browser signed in when signing out everywhere failed, so it can be tried again", async () => {
    api(503, { error: { code: "UNAVAILABLE", message: "Your account could not be reached just now." } });
    const res = await signOut(req("POST", "/api/account/sign-out", { everywhere: true }));
    expect(res.status).toBe(503);
    expect(jar.get("nv_a")).toBe(TOKEN);
  });

  it("signs out everywhere with the visit, then forgets this browser", async () => {
    const f = api(200, { ended: 3 });
    const res = await signOut(req("POST", "/api/account/sign-out", { everywhere: true }));
    expect(res.status).toBe(200);
    expect(sent(f).body).toEqual({ everywhere: true, visit: VISIT });
    expect(jar.has("nv_a")).toBe(false);
  });
});

describe("/auth/google", () => {
  it("starts with only the page to come back to, and goes to Google", async () => {
    const f = api(200, { url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=x", flow: "F".repeat(43) });
    const res = await start(req("GET", "/auth/google?next=%2Fcollections", undefined, { "user-agent": "Mozilla/5.0 (Macintosh) Chrome/131.0 Safari/537.36" }));
    expect(sent(f).body).toEqual({ next: "/collections" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(/^https:\/\/accounts\.google\.com\//);
    expect(jar.get("nv_af")).toBe("F".repeat(43));
  });

  it("never sends the shopper anywhere but Google", async () => {
    api(200, { url: "https://evil.example/o/oauth2", flow: "F".repeat(43) });
    const res = await start(req("GET", "/auth/google", undefined, { "user-agent": "Mozilla/5.0 (Macintosh) Chrome/131.0 Safari/537.36" }));
    expect(res.headers.get("location")).toBe("http://localhost:3100/sign-in?error=google");
    expect(jar.has("nv_af")).toBe(false);
  });
});
