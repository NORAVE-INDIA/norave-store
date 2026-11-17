import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const jarApi = {
  get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
  set: (k: string, v: string) => void jar.set(k, v),
  delete: (k: string) => void jar.delete(k),
};
vi.mock("next/headers", () => ({ cookies: async () => jarApi }));

import { COOKIE } from "@/lib/analytics/ids";

import { POST } from "./route";

const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
const req = (body: string, headers: Record<string, string> = own) =>
  new Request("http://localhost:3100/api/consent", { method: "POST", headers, body });

beforeEach(() => jar.clear());

describe("POST /api/consent", () => {
  it.each([
    ["a form from another site", { "sec-fetch-site": "cross-site", "content-type": "text/plain" }, '{"choice":"all","x":"="}'],
    ["another site sending JSON", { "sec-fetch-site": "cross-site", "content-type": "application/json" }, '{"choice":"all"}'],
    ["this site sending plain text", { "sec-fetch-site": "same-origin", "content-type": "text/plain" }, '{"choice":"all"}'],
  ])("refuses %s and sets nothing", async (_n, headers, body) => {
    const res = await POST(req(body, headers));
    expect(res.status).toBe(403);
    expect(jar.size).toBe(0);
  });

  it("refuses a body over the limit", async () => {
    const res = await POST(req(JSON.stringify({ choice: "all", pad: "x".repeat(500) })));
    expect(res.status).toBe(400);
    expect(jar.size).toBe(0);
  });

  it("keeps the answer from the notice on this site's own page", async () => {
    expect((await POST(req('{"choice":"all"}'))).status).toBe(204);
    expect(jar.get(COOKIE.choice)).toBe("all");
    expect(jar.get(COOKIE.visitor)).toBeTruthy();
    expect((await POST(req('{"choice":"day"}'))).status).toBe(204);
    expect(jar.get(COOKIE.choice)).toBe("day");
    expect(jar.has(COOKIE.visitor)).toBe(false);
  });

  it("refuses a choice it does not know", async () => {
    expect((await POST(req('{"choice":"maybe"}'))).status).toBe(400);
  });
});
