import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Story } from "@/lib/api/sections";

import { matchStories, searchAll } from "./search-all";

const searchStore = vi.hoisted(() => vi.fn());
const loadStories = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/collections", async (original) => ({ ...(await original<typeof import("@/lib/api/collections")>()), searchStore }));
vi.mock("@/lib/api/pages-load", () => ({ loadStories }));

const story = (slug: string, title: string, excerpt = "", description = ""): Story => ({
  id: slug, slug, title, seo: { title: "", description }, changed: "", story: { date: "2027-01-02", excerpt, image: `/media/${slug}.webp`, alt: "", focus: "50% 50%", side: null },
});
const STORIES = [story("hat", "Care for a felt hat", "Rain, dust and a tired brim."), story("belt", "The care of a buckle"), story("boots", "Boots in winter", "", "Keep leather warm and dry.")];
const slugs = (q: string) => matchStories(q, STORIES).map((s) => s.slug);

describe("matchStories", () => {
  it.each([
    ["felt hat", ["hat"]],
    ["Hats", ["hat"]],
    ["how to care for a felt hat?", ["hat"]],
    ["care", ["hat", "belt"]],
    ["win", ["boots"]],
    ["leather boot", ["boots"]],
    ["felt boots", []],
    ["how to", []],
    ["\u{1F920}", []],
  ])("%s", (q, found) => expect(slugs(q)).toEqual(found));
});

describe("searchAll", () => {
  const found = { query: "hat", products: [], collections: [], stories: [], total: 0 };
  beforeEach(() => {
    searchStore.mockReset().mockResolvedValue(found);
    loadStories.mockReset().mockResolvedValue({ state: "ready", stories: STORIES });
  });
  it("adds the matching stories, never among offers", async () => {
    expect((await searchAll("hat", 6)).stories).toMatchObject([{ slug: "hat", image: "/media/hat.webp", date: "2027-01-02" }]);
    expect((await searchAll("hat", 6, { offers: true })).stories).toEqual([]);
  });
  it("keeps the pieces when the stories cannot load, and still fails when the pieces cannot", async () => {
    loadStories.mockResolvedValue({ state: "unavailable" });
    expect(await searchAll("hat", 6)).toEqual(found);
    searchStore.mockRejectedValue(new Error("down"));
    await expect(searchAll("hat", 6)).rejects.toThrow("down");
  });
});
