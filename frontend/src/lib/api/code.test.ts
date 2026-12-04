import { describe, expect, it } from "vitest";

import { cleanCode, codeHeaders } from "./code";

describe("redeem code text", () => {
  it("reads a code the way the store does, or gives nothing", () => {
    expect(cleanCode(" welcome 10 ")).toBe("WELCOME10");
    expect(cleanCode("summer-sale")).toBe("SUMMER-SALE");
    for (const bad of ["abc", "-ABCD", "ABCD-", "AB%CD", "x".repeat(25)]) expect(cleanCode(bad)).toBe("");
  });

  it("sends only a well formed kept code", () => {
    expect(codeHeaders("WELCOME10")).toEqual({ "x-norave-code": "WELCOME10" });
    expect(codeHeaders("bad code")).toEqual({});
    expect(codeHeaders(undefined)).toEqual({});
  });
});
