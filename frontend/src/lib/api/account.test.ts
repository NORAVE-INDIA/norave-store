import { describe, expect, it } from "vitest";

import { problemOf, readProblem, safeNext } from "./account";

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
