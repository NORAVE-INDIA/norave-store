import { afterEach, describe, expect, it, vi } from "vitest";

import { localDesign } from "./store-design";

afterEach(() => vi.unstubAllEnvs());

describe("localDesign", () => {
  it("takes STORE_DESIGN on this computer", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("STORE_DESIGN", "everyone");
    expect(localDesign("current")).toBe("everyone");
  });

  it("keeps Mission Control's design outside development or for an unknown word", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STORE_DESIGN", "everyone");
    expect(localDesign("current")).toBe("current");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("STORE_DESIGN", "v2");
    expect(localDesign("team")).toBe("team");
  });
});
