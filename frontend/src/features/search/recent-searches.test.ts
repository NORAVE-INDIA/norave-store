import { beforeEach, describe, expect, it } from "vitest";

import { forgetSearch, readRecent, rememberSearch } from "./recent-searches";

beforeEach(() => window.localStorage.clear());

describe("recent searches", () => {
  it("keeps the newest first, each once, and at most five", () => {
    for (const t of ["belt", "hat", "boots", "wallet", "chelsea", "Belt"]) rememberSearch(t);
    expect(readRecent()).toEqual(["Belt", "chelsea", "wallet", "boots", "hat"]);
  });
  it("forgets one search", () => {
    rememberSearch("belt");
    rememberSearch("hat");
    expect(forgetSearch("belt")).toEqual(["hat"]);
    expect(readRecent()).toEqual(["hat"]);
  });
  it("reads a broken list as empty, and drops what is not a search", () => {
    window.localStorage.setItem("norave.recent-searches", "{not json");
    expect(readRecent()).toEqual([]);
    window.localStorage.setItem("norave.recent-searches", JSON.stringify(["ok", 4, ""]));
    expect(readRecent()).toEqual(["ok"]);
  });
});
