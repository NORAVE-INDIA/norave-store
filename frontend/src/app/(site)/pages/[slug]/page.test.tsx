import { beforeEach, describe, expect, it, vi } from "vitest";

const loadPage = vi.fn();
const loadSite = vi.fn();
vi.mock("@/lib/api/pages-load", () => ({ loadPage: (...a: unknown[]) => loadPage(...a) }));
vi.mock("@/lib/seo/house", () => ({ houseShare: () => Promise.resolve([{ url: "https://i/belt.webp", alt: "The belt" }]) }));
vi.mock("@/lib/api/site", () => ({ loadSite: (...a: unknown[]) => loadSite(...a) }));
vi.mock("@/lib/env", () => ({ env: { NEXT_PUBLIC_SITE_URL: "https://shop.example" } }));
vi.mock("@/components/sections/section-list", () => ({ SectionList: () => null }));
vi.mock("@/components/layout/retry-button", () => ({ RetryButton: () => null }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

import { contentPage } from "@/features/pages/content-page";
import { V2_DRAW } from "@/v2/sections/draw";

import ContentPage, { generateMetadata } from "./page";

const props = (slug: string) => ({ params: Promise.resolve({ slug }) }) as never;
const page = {
  id: "1",
  slug: "our-story",
  title: "Our story",
  seo: { title: "", description: "" },
  sections: [{ id: "t", type: "text", eyebrow: "", heading: "", body: "Made **slowly**.", cta: null, align: "left" }],
};

beforeEach(() => {
  loadPage.mockReset();
  loadSite.mockReset();
  notFound.mockClear();
  loadSite.mockResolvedValue({ state: "ready", site: { brand: { name: "NORAVE" } } });
});

describe("content page metadata", () => {
  it("uses the title, a plain description, the canonical and social cards", async () => {
    loadPage.mockResolvedValue({ state: "ready", page });
    const m = await generateMetadata(props("our-story"));
    expect(m.title).toBe("Our story");
    expect(m.description).toBe("Made slowly.");
    expect(m.alternates?.canonical).toBe("/pages/our-story");
    expect(m.openGraph).toMatchObject({ title: "Our story", url: "/pages/our-story", siteName: "NORAVE", images: [{ url: "https://i/belt.webp" }] });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Our story" });
  });
  it("prefers the page's own search settings", async () => {
    loadPage.mockResolvedValue({ state: "ready", page: { ...page, seo: { title: "About", description: "Hello." } } });
    const m = await generateMetadata(props("our-story"));
    expect(m.title).toBe("About");
    expect(m.description).toBe("Hello.");
  });
  it("keeps a published page with no sections indexable, like the sitemap lists it", async () => {
    loadPage.mockResolvedValue({ state: "ready", page: { ...page, sections: [] } });
    const m = await generateMetadata(props("our-story"));
    expect(m.robots).toBeUndefined();
    expect(m.alternates?.canonical).toBe("/pages/our-story");
  });
  it("keeps a missing or unavailable page out of search", async () => {
    for (const state of ["missing", "unavailable"]) {
      loadPage.mockResolvedValue({ state });
      const m = await generateMetadata(props("x"));
      expect(m.robots).toEqual({ index: false });
      expect(m.alternates).toBeUndefined();
    }
  });
});

describe("content page", () => {
  it("answers a real 404 for a missing page", async () => {
    loadPage.mockResolvedValue({ state: "missing" });
    await expect(ContentPage(props("nope"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
  it("does not 404 when the API is down, it offers a retry", async () => {
    loadPage.mockResolvedValue({ state: "unavailable" });
    const out = await ContentPage(props("x"));
    expect(notFound).not.toHaveBeenCalled();
    expect(JSON.stringify(out)).toContain("could not load");
  });
  it("adds a hidden page title when no section shows a heading", async () => {
    loadPage.mockResolvedValue({ state: "ready", page });
    const out = (await ContentPage(props("our-story"))) as { props: { children: unknown[] } };
    expect(out.props.children[1]).toMatchObject({ type: "h1", props: { className: "sr-only", children: "Our story" } });
  });
  it("adds no hidden title when a section already has the heading", async () => {
    const withHeading = { ...page, sections: [{ ...page.sections[0], heading: "Our story" }] };
    loadPage.mockResolvedValue({ state: "ready", page: withHeading });
    const out = (await ContentPage(props("our-story"))) as { props: { children: unknown[] } };
    expect(out.props.children[1]).toBeNull();
  });
  it("renders the breadcrumb and the sections", async () => {
    loadPage.mockResolvedValue({ state: "ready", page });
    const out = (await ContentPage(props("our-story"))) as { props: { children: { props: Record<string, unknown> }[] } };
    const [crumb, , list] = out.props.children;
    const data = crumb.props.data as { itemListElement: { name: string; item: string }[] };
    expect(data.itemListElement).toEqual([
      expect.objectContaining({ name: "Home", item: "https://shop.example/" }),
      expect.objectContaining({ name: "Our story", item: "https://shop.example/pages/our-story" }),
    ]);
    expect(list.props.sections).toBe(page.sections);
  });
  it("keeps today's look and the trending rail in today's store; the new one draws its own sections without the rail", async () => {
    const rail = { id: "r", type: "trending" };
    loadPage.mockResolvedValue({ state: "ready", page: { ...page, sections: [...page.sections, rail] } });
    const listOf = (out: unknown) => (out as { props: { children: { props: { sections: unknown[]; draw?: unknown } }[] } }).props.children[2].props;
    const today = listOf(await contentPage("our-story", "today"));
    expect(today.sections).toContainEqual(rail);
    expect(today.draw).toBeUndefined();
    const v2 = listOf(await contentPage("our-story", "v2"));
    expect(v2.sections).toEqual(page.sections);
    expect(v2.draw).toBe(V2_DRAW);
  });
});
