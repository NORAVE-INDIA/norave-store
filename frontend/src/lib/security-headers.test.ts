import { describe, expect, it } from "vitest";

import { securityHeaders } from "./security-headers";

const named = (production: boolean) => Object.fromEntries(securityHeaders(production).map((h) => [h.key, h.value]));

describe("securityHeaders", () => {
  it("keeps every other site from framing the store and the browser from guessing file types", () => {
    const h = named(true);
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(h["Content-Security-Policy"]).toContain("form-action 'self'");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Strict-Transport-Security"]).toContain("max-age=63072000");
  });

  it("sends no HSTS on a local run, which has no https", () => {
    expect(named(false)["Strict-Transport-Security"]).toBeUndefined();
  });
});
