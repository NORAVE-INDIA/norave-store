import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiGet = vi.fn();
const loadSite = vi.fn();
const loadPage = vi.fn();
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/lib/api/client", () => ({ apiGet: (...a: unknown[]) => apiGet(...a), ApiError: class extends Error {} }));
vi.mock("@/lib/api/site", () => ({ loadSite: () => loadSite() }));
vi.mock("@/lib/env", () => ({ env: { NEXT_PUBLIC_SITE_URL: "https://shop.example" } }));
vi.mock("@/components/sections/section-list", () => ({ SectionList: ({ titled }: { titled?: boolean }) => <p>{titled ? "Sections under a title" : "The sections"}</p> }));
vi.mock("@/v2/sections/draw", () => ({ V2_DRAW: {} }));

import { pageListSchema, pageSchema, storiesOf } from "@/lib/api/sections";
import { storyJsonLd } from "@/lib/seo/json-ld";
import { pageSearch, socialMetadata } from "@/lib/seo/meta";
import { isMissingPage, pageToCheck } from "@/lib/seo/missing-page";
import { buildSitemapEntries } from "@/lib/seo/sitemap";

import { contentPage } from "./content-page";
import { JournalBody } from "./journal-body";

const story = (date: string, over = {}) => ({ date, excerpt: "How to measure.", image: "/media/a.webp", alt: "A felt hat", focus: "40% 60%", ...over });
const row = (slug: string, over = {}) => ({ id: slug, slug, title: `Title ${slug}`, seo: { title: "", description: "" }, ...over });
const site = (nav: { label: string; href: string }[] = []) => ({ state: "ready", site: { nav, footer: { columns: [] }, brand: { name: "NORAVÉ" }, notify: undefined } });
const LIST = { pages: [row("old", { story: story("2027-01-02") }), row("about"), row("new", { story: story("2027-02-01") }), row("new-too", { story: story("2027-02-01") })] };

beforeEach(() => {
  apiGet.mockReset();
  apiGet.mockImplementation(async (path: string, schema: { parse: (v: unknown) => unknown }) => schema.parse(path === "/v1/pages" ? LIST : loadPage()));
  loadSite.mockResolvedValue(site());
});

describe("the stories of the page list", () => {
  it("are the pages with a story, newest first, one day in Mission Control's order", () => {
    expect(storiesOf(pageListSchema.parse(LIST).pages).map((s) => s.slug)).toEqual(["new", "new-too", "old"]);
  });
  it("keep a page whose story does not read well, without the story", () => {
    const bad = pageListSchema.parse({ pages: [row("a", { story: story("soon") }), row("b", { story: story("2027-01-02", { image: "https://evil.example/a.webp" }) }), row("c", { story: 5, changed: 7 })] });
    expect(bad.pages.map((p) => [p.slug, p.story, p.changed])).toEqual([["a", null, ""], ["b", null, ""], ["c", null, ""]]);
  });
});

describe("the Journal page", () => {
  it("shows each story as one link to its page, with its cover, day and words", async () => {
    const { container } = render(await JournalBody());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Journal");
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/pages/new", "/pages/new-too", "/pages/old"]);
    expect(links[2]).toHaveTextContent("2 Jan 2027Title oldHow to measure.");
    expect(container.querySelector("img")).toHaveAttribute("alt", "A felt hat");
  });
  it("takes its name from the menu", async () => {
    loadSite.mockResolvedValue(site([{ label: "Stories", href: "/journal" }]));
    render(await JournalBody());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Stories");
  });
  it("shows the search description when a story has no excerpt", async () => {
    apiGet.mockResolvedValue(pageListSchema.parse({ pages: [row("a", { seo: { title: "", description: "From search." }, story: story("2027-01-02", { excerpt: "" }) })] }));
    render(await JournalBody());
    expect(screen.getByText("From search.")).toBeInTheDocument();
  });
  it("is not found with no story, and says so plainly when the store cannot answer", async () => {
    apiGet.mockResolvedValue({ pages: [] });
    await expect(JournalBody()).rejects.toThrow("NOT_FOUND");
    apiGet.mockRejectedValue(new Error("down"));
    render(await JournalBody());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("These stories could not load.");
  });
});

describe("a story's own page", () => {
  const open = async (over = {}) => {
    loadPage.mockReturnValue({ ...row("hat-size"), sections: [], ...over });
    return render(await contentPage("hat-size", "today"));
  };
  const data = (c: HTMLElement) => [...c.querySelectorAll("script")].map((s) => JSON.parse(s.textContent ?? "{}"));

  it("opens with the way back, Journal and its day, and its title when no section has one", async () => {
    const { container } = await open({ story: story("2027-01-12") });
    expect(screen.getByRole("link", { name: "Journal" })).toHaveAttribute("href", "/journal");
    expect(screen.getByText("12 Jan 2027")).toHaveAttribute("datetime", "2027-01-12");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Title hat-size");
    const [trail, post] = data(container);
    expect(trail.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Home", "Journal", "Title hat-size"]);
    expect(post["@type"]).toBe("BlogPosting");
  });
  it("leaves the title to a first section that has one", async () => {
    await open({ story: story("2027-01-12"), sections: [{ id: "d", type: "document", heading: "Hat size", body: "Words" }] });
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });
  it("keeps its title when a text under it has a heading, which is then not a second page title", async () => {
    await open({ story: story("2027-01-12"), sections: [{ id: "t", type: "text", heading: "After rain", body: "Words" }] });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Title hat-size");
    expect(screen.getByText("Sections under a title")).toBeInTheDocument();
  });
  it("changes nothing on a page that is no story", async () => {
    const { container } = await open();
    expect(screen.queryByRole("link", { name: "Journal" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("sr-only");
    expect(data(container)).toHaveLength(1);
  });
});

describe("a story for search engines", () => {
  const page = (over = {}) => pageSchema.parse({ ...row("hat-size"), story: story("2027-01-12"), sections: [], ...over });

  it("is a blog post by the house", () => {
    expect(storyJsonLd(page(), "NORAVÉ", "https://shop.example/")).toMatchInlineSnapshot(`
      {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "author": {
          "@id": "https://shop.example/#organization",
          "@type": "Organization",
          "name": "NORAVÉ",
          "url": "https://shop.example/",
        },
        "datePublished": "2027-01-12",
        "description": "How to measure.",
        "headline": "Title hat-size",
        "image": [
          "https://shop.example/media/a.webp",
        ],
        "mainEntityOfPage": "https://shop.example/pages/hat-size",
        "publisher": {
          "@id": "https://shop.example/#organization",
          "@type": "Organization",
          "logo": {
            "@type": "ImageObject",
            "url": "https://shop.example/apple-icon.png",
          },
          "name": "NORAVÉ",
          "url": "https://shop.example/",
        },
        "url": "https://shop.example/pages/hat-size",
      }
    `);
    expect(storyJsonLd(pageSchema.parse({ ...row("about"), sections: [] }), "NORAVÉ", "https://shop.example")).toBeNull();
  });
  it("says when it changed only after its own day", () => {
    const doc = (updated: string) => ({ sections: [{ id: "d", type: "document", heading: "", body: "Words", updated }] });
    expect(storyJsonLd(page(doc("2027-02-01")), "N", "https://shop.example")).toMatchObject({ dateModified: "2027-02-01" });
    expect(storyJsonLd(page(doc("2027-01-01")), "N", "https://shop.example")).not.toHaveProperty("dateModified");
  });
  it("is shared as an article, described by its excerpt", () => {
    const { title, description } = pageSearch(page());
    expect(description).toBe("How to measure.");
    expect(socialMetadata({ siteName: "NORAVÉ", title, description, url: "/pages/hat-size", images: [], published: "2027-01-12" }).openGraph).toMatchObject({ type: "article", publishedTime: "2027-01-12" });
  });
  it("puts the Journal and known change days in the sitemap", () => {
    const base = { siteUrl: "https://shop.example", slugs: [], hasContact: false, pageSlugs: ["hat-size", "about"] };
    expect(buildSitemapEntries({ ...base, journal: "2027-01-12", pageChanged: new Map([["hat-size", "2027-01-12"]]), covers: new Map([["hat-size", "/media/a.webp"]]) }).slice(1)).toEqual([
      { url: "https://shop.example/journal", lastModified: "2027-01-12" },
      { url: "https://shop.example/pages/hat-size", lastModified: "2027-01-12", images: ["https://shop.example/media/a.webp"] },
      { url: "https://shop.example/pages/about" },
    ]);
    expect(buildSitemapEntries(base).map((e) => e.url)).not.toContain("https://shop.example/journal");
  });
  it("answers a real 404 for a Journal with no story, never for an outage", async () => {
    expect(pageToCheck("/journal/")).toEqual({ kind: "journal" });
    const missing = (status: number, body: unknown) => isMissingPage("/journal", async () => ({ status, body }));
    expect(await missing(200, { pages: [row("about")] })).toBe(true);
    expect(await missing(200, LIST)).toBe(false);
    expect(await missing(503, {})).toBe(false);
    expect(await isMissingPage("/journal", async () => null)).toBe(false);
  });
});
