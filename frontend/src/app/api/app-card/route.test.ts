import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const options = new Map<string, { maxAge: number; httpOnly: boolean }>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
    set: (k: string, v: string, o: { maxAge: number; httpOnly: boolean }) => {
      jar.set(k, v);
      options.set(k, o);
    },
  }),
}));

import { APP_COOKIE, REST_S } from "@/lib/app-card";

import { POST } from "./route";

const own = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
const req = (body: string, headers: Record<string, string> = own) => new Request("http://localhost:3100/api/app-card", { method: "POST", headers, body });

beforeEach(() => {
  jar.clear();
  options.clear();
});

describe("POST /api/app-card", () => {
  it.each([
    ["another site", { ...own, "sec-fetch-site": "cross-site" }, '{"did":"later"}', 403],
    ["plain text", { ...own, "content-type": "text/plain" }, '{"did":"later"}', 403],
    ["an answer it does not know", own, '{"did":"everything"}', 400],
    ["a field it does not know", own, '{"did":"later","days":9000}', 400],
    ["something that is not JSON", own, "later", 400],
    ["nothing", own, "", 400],
    ["a body over the limit", own, JSON.stringify({ did: "later", pad: "x".repeat(500) }), 400],
  ])("refuses %s and remembers nothing", async (_n, headers, body, status) => {
    expect((await POST(req(body, headers))).status).toBe(status);
    expect(jar.size).toBe(0);
  });

  it("remembers what the page may read back: shown three times, then at rest", async () => {
    for (const want of ["1", "2", "rest"]) {
      expect((await POST(req('{"did":"shown"}'))).status).toBe(204);
      expect(jar.get(APP_COOKIE.card)).toBe(want);
    }
    expect(jar.get(APP_COOKIE.shown)).toBe("1");
    expect(options.get(APP_COOKIE.card)).toMatchObject({ maxAge: REST_S, httpOnly: false });
  });
});
