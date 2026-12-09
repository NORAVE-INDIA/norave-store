import { describe, expect, it } from "vitest";

import { isV2Marked, ORIGIN_HEADER, originAllowed, originHeaders, v2Mark } from "./origin-lock";

const secret = "s".repeat(40);

describe("originAllowed", () => {
  it.each([
    ["no secret in development", null, undefined, "development", true],
    ["no secret and no env", null, undefined, undefined, true],
    ["no secret in staging fails closed", secret, undefined, "staging", false],
    ["no secret in production fails closed", secret, undefined, "production", false],
    ["missing header", null, secret, "staging", false],
    ["wrong header", "nope", secret, "staging", false],
    ["longer header", `${secret}x`, secret, "staging", false],
    ["same length, last letter wrong", `${"s".repeat(39)}t`, secret, "staging", false],
    ["same letters, one accented (more bytes)", `${"s".repeat(39)}é`, secret, "staging", false],
    ["right header", secret, secret, "production", true],
  ])("%s", (_name, got, s, env, want) => {
    expect(originAllowed(got, s, env)).toBe(want);
  });
});

describe("originHeaders", () => {
  it("adds the header only when a secret is set", () => {
    expect(originHeaders(undefined)).toEqual({});
    expect(originHeaders(secret)).toEqual({ [ORIGIN_HEADER]: secret });
  });
});

describe("the new store mark (Phase 19c)", () => {
  it("only the proxy's mark passes where there is a secret, so a shopper cannot send one to see the new store early", () => {
    expect(isV2Marked(v2Mark("s3cret"), "s3cret")).toBe(true);
    for (const got of [null, "", "1", "local", "s3cre", "s3cret "]) expect(isV2Marked(got, "s3cret"), String(got)).toBe(false);
  });

  it("on this computer, with no secret, the local mark passes and nothing is missing", () => {
    expect(isV2Marked(v2Mark(undefined), undefined)).toBe(true);
    expect(isV2Marked(null, undefined)).toBe(false);
  });
});
