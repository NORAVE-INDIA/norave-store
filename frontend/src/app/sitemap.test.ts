import { beforeEach, describe, expect, it, vi } from "vitest";

const apiGet = vi.fn();
const listProducts = vi.fn();
const listCollections = vi.fn();
const loadSite = vi.fn();
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/api/client", () => ({ apiGet: (...a: unknown[]) => apiGet(...a) }));
vi.mock("@/lib/api/products", () => ({ listProducts: (...a: unknown[]) => listProducts(...a) }));
vi.mock("@/lib/api/collections", () => ({ listCollections: (...a: unknown[]) => listCollections(...a) }));
vi.mock("@/lib/api/site", () => ({ loadSite: (...a: unknown[]) => loadSite(...a) }));
vi.mock("@/lib/env", () => ({ env: { NEXT_PUBLIC_SITE_URL: "https://shop.example" } }));

import sitemap from "./sitemap";

beforeEach(() => {
  apiGet.mockReset();
  listProducts.mockReset();
  loadSite.mockReset();
  listProducts.mockResolvedValue({ products: [], next_cursor: null });
  listCollections.mockReset();
  listCollections.mockResolvedValue([]);
  loadSite.mockResolvedValue({ state: "ready", site: { mode: { state: "open" }, contact: null } });
});

describe("sitemap", () => {
  it("lists the published content pages", async () => {
    apiGet.mockResolvedValue({ pages: [{ slug: "our-story", title: "Our story" }] });
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://shop.example/pages/our-story");
  });
  it("lists the Journal and each story with its day and cover, and nothing of it while the store is closed", async () => {
    apiGet.mockImplementation(async (_: string, schema: { parse: (v: unknown) => unknown }) =>
      schema.parse({ pages: [{ id: "p", slug: "hat-size", title: "Hat size", changed: "2027-02-01", story: { date: "2027-01-12", image: "/media/a.webp" } }] }),
    );
    const list = await sitemap();
    expect(list).toContainEqual({ url: "https://shop.example/journal", lastModified: "2027-01-12" });
    expect(list).toContainEqual({ url: "https://shop.example/pages/hat-size", lastModified: "2027-02-01", images: ["https://shop.example/media/a.webp"] });
    loadSite.mockResolvedValue({ state: "ready", site: { mode: { state: "coming_soon" }, contact: null } });
    expect((await sitemap()).map((e) => e.url)).toEqual(["https://shop.example/"]);
  });
  it("lists the live collections and the page of every collection", async () => {
    apiGet.mockResolvedValue({ pages: [] });
    listCollections.mockResolvedValue([{ slug: "cowboy-hats", name: "Cowboy hats", description: "", cover: null, count: 2 }]);
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://shop.example/collections");
    expect(urls).toContain("https://shop.example/collections/cowboy-hats");
  });
  it("fails instead of dropping every page when the collection list is down", async () => {
    apiGet.mockResolvedValue({ pages: [] });
    listCollections.mockRejectedValue(new Error("down"));
    await expect(sitemap()).rejects.toThrow();
  });
  it("fails instead of dropping every page when the page list is down", async () => {
    apiGet.mockRejectedValue(new Error("down"));
    await expect(sitemap()).rejects.toThrow();
  });
});
