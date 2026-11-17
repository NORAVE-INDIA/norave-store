import { beforeEach, describe, expect, it, vi } from "vitest";

const apiGet = vi.fn();
vi.mock("./client", async () => {
  class ApiError extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return { ApiError, apiGet: (...a: unknown[]) => apiGet(...a) };
});
// A preview must never be cached: if the loader ever asks for it, this fails.
vi.mock("next/cache", () => ({
  cacheLife: () => {
    throw new Error("the preview must not be cached");
  },
  cacheTag: () => {
    throw new Error("the preview must not be cached");
  },
}));

import { ApiError } from "./client";
import { loadPreview } from "./preview";

beforeEach(() => {
  apiGet.mockReset();
});

describe("loadPreview", () => {
  it("sends the token in the Authorization header and returns the draft", async () => {
    apiGet.mockResolvedValue({ site: { brand: { name: "NORAVE" } }, home: [{ id: "a", type: "band" }], pages: [], back: "https://mc.example/pages" });
    const r = await loadPreview("v1.k1.abc.def");
    expect(apiGet.mock.calls[0][0]).toBe("/v1/preview");
    expect(apiGet.mock.calls[0][2]).toEqual({ Authorization: "Preview v1.k1.abc.def" });
    expect(r).toMatchObject({ state: "ready", back: "https://mc.example/pages", home: [{ type: "band" }] });
  });

  it.each([undefined, null, "", "has space", "line\nbreak", "a".repeat(2049), "semi;colon"])("treats %j as ended without asking the API", async (t) => {
    expect(await loadPreview(t as string)).toEqual({ state: "ended" });
    expect(apiGet).not.toHaveBeenCalled();
  });

  it.each([
    [401, "PREVIEW_INVALID"],
    [410, "PREVIEW_EXPIRED"],
  ])("a %i answer means the preview has ended", async (status, code) => {
    apiGet.mockRejectedValue(new ApiError(status, code, "x"));
    expect(await loadPreview("v1.k1.a.b")).toEqual({ state: "ended" });
  });

  it.each([
    ["unreachable", () => new ApiError(503, "UNREACHABLE", "x")],
    ["server error", () => new ApiError(500, "INTERNAL", "x")],
    ["bad shape", () => new ApiError(502, "BAD_SHAPE", "x")],
    ["a thrown error", () => new Error("boom")],
  ])("%s is unavailable, never ended", async (_name, make) => {
    apiGet.mockRejectedValue(make());
    expect(await loadPreview("v1.k1.a.b")).toEqual({ state: "unavailable" });
  });
});

describe("the preview answer shape", () => {
  it("drops a bad page row and a bad section, and fills a missing back address", async () => {
    // Run the real schema through the real apiGet shape by capturing the schema the loader passes.
    apiGet.mockResolvedValue({});
    await loadPreview("v1.k1.a.b");
    const schema = apiGet.mock.calls[0][1] as { parse: (v: unknown) => { pages: unknown[]; home: unknown[]; back: string } };
    const site = {
      brand: { name: "N", tagline: "" },
      announcement: null,
      nav: [],
      footer: { columns: [], social: [], note: "" },
      home: { eyebrow: "", headline: "", body: "", cta: null },
      seo: { title: "", title_template: "", description: "" },
      preview: true,
    };
    const out = schema.parse({
      site,
      home: { sections: [{ id: "1", type: "band" }, { id: "2", type: "nonsense" }] },
      pages: [{ id: "p", slug: "our-story", title: "Our story", sections: [] }, { nope: true }],
    });
    expect(out.home).toHaveLength(1);
    expect(out.pages).toHaveLength(1);
    expect(out.back).toBe("");
  });
});
