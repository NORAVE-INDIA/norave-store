import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Section } from "@/lib/api/sections";
import type { Site } from "@/lib/api/site";
import { FRAME_WORDS } from "@/lib/frame-words";
import { lineWords } from "@/lib/markdown";

import { lastWordItalic } from "./aurora-opening";
import { V2Home } from "./v2-home";

// The hat is a 3D scene and the rest of the page is drawn by the section list; neither is what these tests read.
vi.mock("@/components/brand/hat-hero", () => ({ HatHero: () => <div data-testid="hat" /> }));
vi.mock("@/components/sections/section-list", () => ({ SectionList: () => <div data-testid="sections" />, featuredCards: async () => new Map() }));
vi.mock("@/lib/api/products-load", () => ({ loadProducts: async () => [] }));

describe("the opening's headline", () => {
  it("sets its last word in italic, unless Mission Control already set its own italic", () => {
    const set = lastWordItalic(lineWords("The House of Western Couture"));
    expect(set.at(-1)?.every((r) => r.em)).toBe(true);
    expect(set.slice(0, -1).every((w) => w.every((r) => !r.em))).toBe(true);
    const own = lineWords("The *House* of Western Couture");
    expect(lastWordItalic(own)).toEqual(own);
    expect(lastWordItalic([])).toEqual([]);
  });
});

describe("the home page's opening", () => {
  const SITE = { frame: FRAME_WORDS, notify: {} } as unknown as Site;
  const hero = (hat: boolean): Section => ({ type: "hero", id: "h", eyebrow: "Estd 2026", headline: "The House of Western Couture", body: "", cta: null, hat });

  it("draws the Aurora opening for a hero on its own, the hat first when Mission Control asks for it, and no promise row", async () => {
    const { unmount } = render(await V2Home({ site: SITE, sections: [hero(true)], page: "" }));
    expect(screen.getByRole("heading", { level: 1, name: "The House of Western Couture" })).toBeInTheDocument();
    expect(screen.getByTestId("hat")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Our promises" })).toBeNull();
    // no small line in a pill above the headline (owner, 9 Dec 2026): it sits under the logo
    expect(screen.queryByText("Estd 2026")).toBeNull();
    // no arrow down to the trending rail (owner, 10 Dec 2026)
    expect(screen.queryByRole("link", { name: /rail|trending/i })).toBeNull();
    unmount();
    render(await V2Home({ site: SITE, sections: [hero(false)], page: "" }));
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByTestId("hat")).toBeNull();
  });

  it("leaves any other first section to the section list", async () => {
    render(await V2Home({ site: SITE, sections: [{ type: "lookbook", id: "l", heading: "Looks" }], page: "" }));
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getAllByTestId("sections").length).toBeGreaterThan(0);
  });
});
