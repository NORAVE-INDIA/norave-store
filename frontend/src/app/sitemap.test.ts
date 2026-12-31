import { beforeEach, describe, expect, it, vi } from "vitest";

const apiGet = vi.fn();
const listProducts = vi.fn();
const listCollections = vi.fn();
const loadSite = vi.fn();
const siteIn = (mode: string, women = "off") => ({ state: "ready", site: { mode: { state: mode }, contact: null, women: { state: women } } });
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/api/client", () => ({ apiGet: (...a: unknown[]) => apiGet(...a) }));
vi.mock("@/lib/api/products", () => ({ listProducts: (...a: unknown[]) => listProducts(...a) }));
const getLooks = vi.fn();
vi.mock("@/lib/api/looks", () => ({ getLooks: (...a: unknown[]) => getLooks(...a) }));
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
  getLooks.mockReset();
  getLooks.mockResolvedValue([]);
  loadSite.mockResolvedValue(siteIn("open"));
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
    loadSite.mockResolvedValue(siteIn("coming_soon", "everyone"));
    expect((await sitemap()).map((e) => e.url)).toEqual(["https://shop.example/"]);
  });
  it("lists the women's pages only once everyone may open them, and only the ones with something on them", async () => {
    const story = (side: string) => ({ id: "p", slug: "pearl", title: "Pearl", story: { date: "2027-01-12", image: "/media/a.webp", side } });
    const hers = async (state: string, side: string) => {
      apiGet.mockImplementation(async (_: string, schema: { parse: (v: unknown) => unknown }) => schema.parse({ pages: [story(side)] }));
      loadSite.mockResolvedValue(siteIn("open", state));
      return (await sitemap()).map((e) => e.url.replace("https://shop.example", "")).filter((u) => u.startsWith("/women"));
    };
    expect(await hers("off", "women")).toEqual([]);
    expect(await hers("team", "women")).toEqual([]);
    expect(await hers("everyone", "men")).toEqual(["/women", "/women/shop"]);
    getLooks.mockResolvedValue([{}]);
    expect(await hers("everyone", "women")).toEqual(["/women", "/women/shop", "/women/lookbook", "/women/journal"]);
    // The men's Lookbook is there whenever it has a look.
    expect((await sitemap()).map((e) => e.url)).toContain("https://shop.example/lookbook");
    getLooks.mockImplementation(async (side) => (side === "women" ? [{}] : []));
    expect((await sitemap()).map((e) => e.url)).not.toContain("https://shop.example/lookbook");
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
