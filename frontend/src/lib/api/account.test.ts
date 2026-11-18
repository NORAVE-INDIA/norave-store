import { describe, expect, it } from "vitest";

import { isGoogle, problemOf, readProblem, safeNext } from "./account";

describe("safeNext", () => {
  it.each([
    ["/products/hat", "/products/hat"],
    ["/collections/boots?size=9", "/collections/boots?size=9"],
    ["/account", "/account"],
    ["", "/"],
    [undefined, "/"],
    ["https://elsewhere.example", "/"],
    ["//elsewhere.example", "/"],
    ["/\\elsewhere.example", "/"],
    ["/%2F/elsewhere.example", "/"],
    ["/x%0d%0aSet-Cookie:a=b", "/"],
    ["/auth/google", "/"],
    ["/api/account", "/"],
    ["/sign-in?next=/x", "/"],
    [`/${"a".repeat(300)}`, "/"],
  ])("%s goes to %s", (input, want) => {
    expect(safeNext(input)).toBe(want);
  });
});

describe("sign in problems", () => {
  it("names every refusal the store API gives", () => {
    expect(problemOf("SIGN_IN_EXPIRED")).toBe("expired");
    expect(problemOf("SIGN_IN_BLOCKED")).toBe("blocked");
    expect(problemOf("EMAIL_TAKEN")).toBe("taken");
    expect(problemOf("SOMETHING_NEW")).toBe("unknown");
  });
  it("reads only known problems from the address", () => {
    expect(readProblem("cancelled")).toBe("cancelled");
    expect(readProblem("<script>")).toBeNull();
    expect(readProblem(["cancelled"])).toBeNull();
  });
});

describe("isGoogle", () => {
  it("allows only Google's own sign in page in production", () => {
    expect(isGoogle("https://accounts.google.com/o/oauth2/v2/auth?client_id=x", true)).toBe(true);
    expect(isGoogle("http://accounts.google.com/o/oauth2/v2/auth", true)).toBe(false);
    expect(isGoogle("https://accounts.google.com.evil.example/", true)).toBe(false);
    expect(isGoogle("https://user@accounts.google.com/", true)).toBe(false);
    expect(isGoogle("javascript:alert(1)", true)).toBe(false);
    expect(isGoogle("http://localhost:8190/auth", true)).toBe(false);
    expect(isGoogle("not an address", true)).toBe(false);
  });
  it("also allows the stand-in Google on this computer in development", () => {
    expect(isGoogle("http://localhost:8190/auth", false)).toBe(true);
    expect(isGoogle("http://127.0.0.1:8190/auth", false)).toBe(true);
    expect(isGoogle("http://example.com/auth", false)).toBe(false);
  });
});
