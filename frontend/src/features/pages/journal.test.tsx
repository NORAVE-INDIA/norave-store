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

import { pageListSchema, pageSchema, parseSections, storiesOf } from "@/lib/api/sections";
import { FRAME_WORDS } from "@/lib/frame-words";
import { storyJsonLd } from "@/lib/seo/json-ld";
import { pageSearch, socialMetadata } from "@/lib/seo/meta";
import { isMissingPage, pageToCheck } from "@/lib/seo/missing-page";
import { buildSitemapEntries } from "@/lib/seo/sitemap";

import { contentPage, nextStory } from "./content-page";
import { JournalBody } from "./journal-body";
import { storyBlocks } from "./story-article";

const story = (date: string, over = {}) => ({ date, excerpt: "How to measure.", image: "/media/a.webp", alt: "A felt hat", focus: "40% 60%", ...over });
const row = (slug: string, over = {}) => ({ id: slug, slug, title: `Title ${slug}`, seo: { title: "", description: "" }, ...over });
const site = (nav: { label: string; href: string }[] = [], women = "off") => ({ state: "ready", site: { nav, footer: { columns: [] }, brand: { name: "NORAVÉ" }, notify: undefined, women: { state: women, nav: [] }, frame: { ...FRAME_WORDS, journal_intro: "Care, from the house." } } });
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
  it("says what it holds under its title, in Mission Control's words", async () => {
    render(await JournalBody());
    expect(screen.getByText("Care, from the house.")).toBeInTheDocument();
    loadSite.mockResolvedValue({ state: "unavailable" });
    render(await JournalBody());
    expect(screen.getByText(FRAME_WORDS.journal_intro)).toBeInTheDocument();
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
  it("opens with its cover and its few words, then its parts, numbered, under one page title", async () => {
    const { container } = await open({
      story: story("2027-01-12"),
      sections: [
        { id: "a", type: "text", heading: "After rain", body: "Let it dry." },
        { id: "p", type: "photo", image: "/media/b.webp", alt: "The brim", caption: "Cooled steam" },
        { id: "b", type: "text", heading: "The brim", body: "Steam it.", eyebrow: "At home" },
      ],
    });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("img").map((i) => i.getAttribute("alt"))).toEqual(["A felt hat", "The brim"]);
    expect(screen.getByText("How to measure.")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["After rain", "The brim"]);
    // A part says its own label when Mission Control gave one, else its number.
    expect([...container.querySelectorAll("section .rule-label")].map((l) => l.textContent)).toEqual(["Part 01", "At home"]);
    expect(screen.getByText("Cooled steam")).toBeInTheDocument();
  });
  it("takes its title from a reading page that comes first, and leaves a hero to open by itself", async () => {
    await open({ story: story("2027-01-12"), sections: [{ id: "d", type: "document", heading: "Hat size", body: "Words" }] });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hat size");
    expect(screen.queryByText("How to measure.")).not.toBeInTheDocument();
    expect(screen.getByText("Sections under a title")).toBeInTheDocument();
  });
  it("adds no title or cover above a hero", async () => {
    await open({ story: story("2027-01-12"), sections: [{ id: "h", type: "hero", headline: "Big" }] });
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByAltText("A felt hat")).not.toBeInTheDocument();
    expect(screen.getByText("The sections")).toBeInTheDocument();
  });
  it("ends with the next story and the way back to them all, and still opens when the others cannot load", async () => {
    loadPage.mockReturnValue({ ...row("old", { story: story("2027-01-02") }), sections: [] });
    const { unmount } = render(await contentPage("old", "today"));
    expect(screen.getByRole("link", { name: /Next story/ })).toHaveAttribute("href", "/pages/new");
    expect(screen.getByRole("link", { name: "All stories" })).toHaveAttribute("href", "/journal");
    unmount();
    apiGet.mockImplementation(async (path: string, schema: { parse: (v: unknown) => unknown }) => {
      if (path === "/v1/pages") throw new Error("down");
      return schema.parse(loadPage());
    });
    render(await contentPage("old", "today"));
    expect(screen.queryByRole("link", { name: /Next story/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All stories" })).toBeInTheDocument();
  });
  it("changes nothing on a page that is no story", async () => {
    const { container } = await open();
    expect(screen.queryByRole("link", { name: "Journal" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("sr-only");
    expect(data(container)).toHaveLength(1);
  });
});

describe("a women's story", () => {
  const LISTED = { pages: [row("his", { story: story("2027-02-01", { side: "men" }) }), row("hers", { story: story("2027-01-02", { side: "women" }) }), row("hat-size", { story: story("2027-01-12", { side: "women" }) })] };
  const open = async (women: string, look: "today" | "v2" = "v2") => {
    loadSite.mockResolvedValue(site([], women));
    apiGet.mockImplementation(async (path: string, schema: { parse: (v: unknown) => unknown }) =>
      schema.parse(path.startsWith("/v1/pages") && !path.startsWith("/v1/pages/") ? LISTED : { ...row("hat-size"), sections: [], story: story("2027-01-12", { side: "women" }) }),
    );
    return render(await contentPage("hat-size", look));
  };

  it("opens on her side once that is open, and goes on to her own stories only", async () => {
    const { container } = await open("everyone");
    expect(container.querySelector("a[href='/women/journal']")).toBeInTheDocument();
    expect(container.querySelector("a[href='/pages/hers']")).toBeInTheDocument();
    expect(container.querySelector("a[href='/pages/his'], a[href='/journal']")).toBeNull();
    const [trail] = [...container.querySelectorAll("script[type='application/ld+json']")].map((s) => JSON.parse(s.textContent ?? "{}"));
    expect(trail.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Home", "Women", "Journal", "Title hat-size"]);
  });

  it("while her side is closed it is an ordinary story of the one Journal", async () => {
    const { container } = await open("off");
    expect(container.querySelector("a[href='/journal']")).toBeInTheDocument();
    expect(container.querySelector("a[href^='/women']")).toBeNull();
  });
});

describe("the order of a story", () => {
  const stories = storiesOf(pageListSchema.parse(LIST).pages);
  it("goes on to the next older story, back to the newest after the oldest, and nowhere from the only one", () => {
    expect(["new", "new-too", "old", "hidden"].map((s) => nextStory(s, stories)?.slug)).toEqual(["new-too", "old", "new", "new"]);
    expect(nextStory("new", stories.slice(0, 1))).toBeNull();
    expect(nextStory("new", [])).toBeNull();
  });
  it("puts words beside the cover, then beside the photo they follow, and any other section on its own", () => {
    const t = (id: string) => ({ id, type: "text", body: "Words" });
    const p = (id: string) => ({ id, type: "photo", image: "/media/a.webp" });
    const { lead, blocks } = storyBlocks(parseSections([t("1"), t("2"), p("3"), t("4"), t("5"), p("6"), { id: "7", type: "signup" }, { id: "8", type: "lookbook" }, t("9")]));
    expect(lead.map((s) => s.id)).toEqual(["1", "2"]);
    expect(blocks.map((b) => (b.kind === "wide" ? [b.from, b.to] : [b.photo?.id ?? null, ...b.texts.map((s) => s.id)]))).toEqual([["3", "4", "5"], ["6"], [6, 8], [null, "9"]]);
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
    expect(pageToCheck("/journal/")).toEqual({ kind: "journal", side: "men" });
    const missing = (status: number, body: unknown) => isMissingPage("/journal", async () => ({ status, body }));
    expect(await missing(200, { pages: [row("about")] })).toBe(true);
    expect(await missing(200, LIST)).toBe(false);
    expect(await missing(503, {})).toBe(false);
    expect(await isMissingPage("/journal", async () => null)).toBe(false);
  });
});
