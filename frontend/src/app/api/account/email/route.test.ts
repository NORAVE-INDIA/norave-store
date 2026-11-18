import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Jar = { value: string; path?: string };
const jar = new Map<string, Jar>();
const jarApi = {
  get: (k: string) => (jar.has(k) ? { value: jar.get(k)!.value } : undefined),
  set: (k: string, v: string, o?: { path?: string }) => void jar.set(k, { value: v, path: o?.path }),
  delete: (k: string | { name: string }) => void jar.delete(typeof k === "string" ? k : k.name),
};
vi.mock("next/headers", () => ({ cookies: async () => jarApi, headers: async () => new Headers() }));

import { NextRequest } from "next/server";

import { POST as confirm } from "../password/confirm/route";
import { POST as passwordSignIn } from "../password/sign-in/route";
import { POST as finish } from "./finish/route";
import { POST as start } from "./start/route";

const FLOW = "F".repeat(43);
const TOKEN = "T".repeat(43);
const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
const req = (path: string, body: unknown, headers: Record<string, string> = own) =>
  new NextRequest(`http://localhost:3100${path}`, { method: "POST", headers, body: JSON.stringify(body) });
function api(...answers: Array<[number, unknown]>) {
  const f = vi.fn();
  for (const [status, body] of answers) f.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
}
const sentBody = (f: ReturnType<typeof vi.fn>, i = 0) => JSON.parse(f.mock.calls[i][1].body as string) as Record<string, unknown>;

beforeEach(() => jar.clear());
afterEach(() => vi.unstubAllGlobals());

describe("email code routes", () => {
  it("keeps the code's secret only for the code route, and answers the same whatever the email", async () => {
    const f = api([200, { flow: FLOW }]);
    const res = await start(req("/api/account/email/start", { email: "a@example.com", next: "//elsewhere.example" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: true });
    expect(jar.get("nv_ac")).toEqual({ value: FLOW, path: "/api/account/email" });
    expect(sentBody(f)).toEqual({ email: "a@example.com", next: "/" });
  });

  it("refuses a request from another site before asking the store", async () => {
    const f = api();
    const res = await start(req("/api/account/email/start", { email: "a@example.com" }, { "sec-fetch-site": "cross-site", "content-type": "application/json" }));
    expect(res.status).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });

  it("signs in with the code, keeps the session and drops the code's secret", async () => {
    jar.set("nv_ac", { value: FLOW });
    const f = api([200, { token: TOKEN, next: "/collections/hats", is_new: false, has_password: true }]);
    const res = await finish(req("/api/account/email/finish", { code: " 482 913 " }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/collections/hats", is_new: false, has_password: true });
    expect(sentBody(f)).toMatchObject({ flow: FLOW, code: "482913" });
    expect(jar.get("nv_a")?.value).toBe(TOKEN);
    expect(jar.has("nv_ac")).toBe(false);
    // The bag mark is set, so the next page reads the bag and this device's bag joins the account's.
    expect(jar.get("nv_bh")?.value).toBe("1");
  });

  it("keeps the secret after a wrong code, so the shopper can try again", async () => {
    jar.set("nv_ac", { value: FLOW });
    api([422, { error: { code: "CODE_WRONG", message: "That code is not right." } }]);
    const res = await finish(req("/api/account/email/finish", { code: "111111" }));
    expect(res.status).toBe(422);
    expect(jar.has("nv_ac")).toBe(true);
    expect(jar.has("nv_a")).toBe(false);
  });

  it("says the code ran out when this browser holds no code", async () => {
    const f = api();
    const res = await finish(req("/api/account/email/finish", { code: "123456" }));
    expect(res.status).toBe(410);
    expect(f).not.toHaveBeenCalled();
  });

  it("signs in with a password and keeps where to go only when it is on this store", async () => {
    api([200, { token: TOKEN, next: "/", is_new: false }]);
    const res = await passwordSignIn(req("/api/account/password/sign-in", { email: "a@example.com", password: "boots and a felt hat", next: "https://elsewhere.example" }));
    expect(await res.json()).toEqual({ next: "/" });
    expect(jar.get("nv_a")?.value).toBe(TOKEN);
  });

  it("sends the confirm code to the account's own email, never one the page names", async () => {
    jar.set("nv_a", { value: TOKEN });
    const f = api([200, { name: "A", email: "owner@example.com", batch_emails: false, signed_up_at: null }], [200, { flow: FLOW }]);
    const res = await confirm(req("/api/account/password/confirm", {}));
    expect(res.status).toBe(200);
    expect(sentBody(f, 1)).toMatchObject({ email: "owner@example.com", next: "/account" });
    const named = await confirm(req("/api/account/password/confirm", { email: "someone@example.com" }));
    expect(named.status).toBe(400);
  });
});
