import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));

import robots from "./robots";

afterEach(() => vi.unstubAllEnvs());

describe("robots", () => {
  it("closes /preview to crawlers in production", async () => {
    vi.stubEnv("APP_ENV", "production");
    const r = await robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.disallow).toContain("/preview");
  });

  it("closes the account pages and the sign in routes to crawlers", async () => {
    vi.stubEnv("APP_ENV", "production");
    const r = await robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.disallow).toEqual(expect.arrayContaining(["/account", "/sign-in", "/auth/"]));
  });

  it("closes everything outside production", async () => {
    vi.stubEnv("APP_ENV", "staging");
    const r = await robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.disallow).toBe("/");
  });
});
