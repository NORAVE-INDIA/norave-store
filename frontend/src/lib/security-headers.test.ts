import { describe, expect, it } from "vitest";

import { securityHeaders } from "./security-headers";

const named = (production: boolean, api = "https://norave.in") =>
  Object.fromEntries(securityHeaders(production, api).map((h) => [h.key, h.value]));
const csp = (production: boolean, api?: string) => named(production, api)["Content-Security-Policy"];
const directive = (policy: string, name: string) => policy.split("; ").find((d) => d.startsWith(name + " ")) ?? "";

describe("securityHeaders", () => {
  it("keeps every other site from framing the store and the browser from guessing file types", () => {
    const h = named(true);
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(h["Content-Security-Policy"]).toContain("form-action 'self'");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Strict-Transport-Security"]).toBe("max-age=31536000");
  });

  it("lets only the store's own pages ask for the microphone (search by voice), and nothing the camera or location", () => {
    expect(named(true)["Permissions-Policy"]).toBe("camera=(), microphone=(self), geolocation=()");
  });

  it("sends no HSTS on a local run, which has no https", () => {
    expect(named(false)["Strict-Transport-Security"]).toBeUndefined();
  });

  // Opening check 2 (S14b): scripts only from the store and Razorpay's checkout, never from any other site.
  it("lets scripts come only from the store and Razorpay", () => {
    const scripts = directive(csp(true), "script-src");
    expect(scripts).toBe("script-src 'self' 'unsafe-inline' https://*.razorpay.com");
    expect(directive(csp(true), "default-src")).toBe("default-src 'self'");
    expect(directive(csp(true), "object-src")).toBe("object-src 'none'");
  });

  it("talks only to the store's API and Razorpay, and frames only Razorpay's checkout", () => {
    expect(directive(csp(true, "https://api.norave.in/v1"), "connect-src")).toBe("connect-src 'self' https://api.norave.in https://*.razorpay.com");
    expect(directive(csp(true), "frame-src")).toBe("frame-src https://*.razorpay.com");
    expect(csp(true)).toContain("upgrade-insecure-requests");
    // A production build tried on this computer talks to a plain http API: no upgrade, or its calls would break.
    expect(csp(true, "http://localhost:8100")).not.toContain("upgrade-insecure-requests");
  });

  it("allows the development server's live reload and error overlay only on a local run", () => {
    expect(directive(csp(false, "http://localhost:8100"), "script-src")).toContain("'unsafe-eval'");
    expect(directive(csp(false, "http://localhost:8100"), "connect-src")).toContain("ws:");
    expect(csp(false)).not.toContain("upgrade-insecure-requests");
    expect(directive(csp(true), "script-src")).not.toContain("'unsafe-eval'");
  });
});
