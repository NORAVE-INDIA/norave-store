import { beforeEach, describe, expect, it, vi } from "vitest";

const cacheLife = vi.fn();
const cacheTag = vi.fn();
vi.mock("next/cache", () => ({ cacheLife: (...a: unknown[]) => cacheLife(...a), cacheTag: (...a: unknown[]) => cacheTag(...a) }));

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

import { ApiError } from "./client";
import { loadHome, loadPage, loadPageList } from "./pages-load";

beforeEach(() => {
  cacheLife.mockClear();
  cacheTag.mockClear();
  apiGet.mockReset();
});

describe("loadHome", () => {
  it("returns the sections, cached and tagged site", async () => {
    apiGet.mockResolvedValue({ sections: [{ id: "1", type: "band" }] });
    expect(await loadHome()).toEqual([{ id: "1", type: "band" }]);
    expect(apiGet.mock.calls[0][0]).toBe("/v1/home");
    expect(cacheTag).toHaveBeenCalledWith("site");
    expect(cacheLife).toHaveBeenCalledWith({ stale: 60, revalidate: 60, expire: 3600 });
  });

  it("gives no sections and keeps nothing when the API fails", async () => {
    apiGet.mockRejectedValue(new ApiError(503, "UNREACHABLE", "down"));
    expect(await loadHome()).toEqual([]);
    expect(cacheLife).toHaveBeenCalledWith({ stale: 0, revalidate: 0, expire: 0 });
  });
});

describe("loadPage", () => {
  const page = { id: "p", slug: "about", title: "About", seo: { title: "", description: "" }, sections: [] };

  it("returns a page", async () => {
    apiGet.mockResolvedValue(page);
    const r = await loadPage("about");
    expect(r).toMatchObject({ state: "ready", page: { slug: "about" } });
    expect(apiGet.mock.calls[0][0]).toBe("/v1/pages/about");
    expect(cacheTag).toHaveBeenCalledWith("site");
  });

  it("is missing only for a 404 PAGE_NOT_FOUND, and that is cached", async () => {
    apiGet.mockRejectedValue(new ApiError(404, "PAGE_NOT_FOUND", "no"));
    expect(await loadPage("nope")).toEqual({ state: "missing" });
    expect(cacheLife).toHaveBeenCalledWith({ stale: 60, revalidate: 60, expire: 3600 });
  });

  it("is unavailable, and never kept, on any other failure", async () => {
    apiGet.mockRejectedValue(new ApiError(500, "UNKNOWN", "boom"));
    expect(await loadPage("about")).toEqual({ state: "unavailable" });
    expect(cacheLife).toHaveBeenCalledWith({ stale: 0, revalidate: 0, expire: 0 });
  });

  it("is missing without asking the API for a bad slug", async () => {
    expect(await loadPage("../etc")).toEqual({ state: "missing" });
    expect(await loadPage("A B")).toEqual({ state: "missing" });
    expect(apiGet).not.toHaveBeenCalled();
  });
});

describe("loadPageList", () => {
  it("returns the pages", async () => {
    apiGet.mockResolvedValue({ pages: [{ id: "p", slug: "about", title: "About", seo: { title: "", description: "" } }] });
    expect(await loadPageList()).toHaveLength(1);
    expect(cacheTag).toHaveBeenCalledWith("site");
  });

  it("is empty on failure and never kept", async () => {
    apiGet.mockRejectedValue(new ApiError(503, "UNREACHABLE", "down"));
    expect(await loadPageList()).toEqual([]);
    expect(cacheLife).toHaveBeenCalledWith({ stale: 0, revalidate: 0, expire: 0 });
  });
});
