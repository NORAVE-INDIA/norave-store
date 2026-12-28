import { beforeEach, describe, expect, it, vi } from "vitest";

import { pageAsks } from "./page-asks";
import { TEAM_SIDE_COOKIE } from "./side";

const jar = vi.hoisted(() => new Set<string>());
vi.mock("next/headers", () => ({ cookies: async () => jar }));
beforeEach(() => jar.clear());

describe("the side a page's address asks for", () => {
  it("counts for everyone once her side is open", async () => {
    expect(await pageAsks("women", "everyone")).toBe("women");
    expect(await pageAsks("women", "off")).toBeUndefined();
  });

  it("while only the team has her side, a link shared by one of them opens the whole store for a shopper", async () => {
    expect(await pageAsks("women", "team")).toBeUndefined();
    jar.add(TEAM_SIDE_COOKIE);
    expect(await pageAsks("women", "team")).toBe("women");
  });
});
