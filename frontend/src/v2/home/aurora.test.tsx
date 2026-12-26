import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { seasonSchema } from "@/lib/api/season";
import type { SectionOf } from "@/lib/api/sections";
import type { Site } from "@/lib/api/site";
import { FRAME_WORDS } from "@/lib/frame-words";
import { lineWords } from "@/lib/markdown";

import { lastWordItalic } from "./aurora-opening";
import { V2Home } from "./v2-home";

// The hat is a 3D scene and the rest of the page is drawn by the section list; neither is what these tests read.
vi.mock("@/components/brand/hat-hero", () => ({ HatHero: () => <div data-testid="hat" /> }));
vi.mock("../season/window", () => ({
  SeasonWindow: ({ children }: { children: React.ReactNode }) => <div data-testid="window">{children}</div>,
  SeasonHat: () => <div data-testid="season-hat" />,
}));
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
  const site = (season: object = {}) => ({ frame: FRAME_WORDS, notify: {}, season: seasonSchema.parse(season) }) as unknown as Site;
  const SITE = site();
  const hero = (hat: boolean): SectionOf<"hero"> => ({ type: "hero", id: "h", eyebrow: "Estd 2026", headline: "The House of Western Couture", body: "", cta: null, hat });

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

  it("opens with the season's words and its window while a look runs (W3), the button going to the shop when the hero has none", async () => {
    const words = { christmas: { headline: "The *lights* are on", line: "", button: "" } };
    render(await V2Home({ site: site({ look: "christmas", words }), sections: [hero(true)], page: "" }));
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "The lights are on" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Step inside" })).toHaveAttribute("href", "/shop");
    expect(screen.getByTestId("window")).toBeInTheDocument();
    expect(screen.queryByTestId("hat")).toBeNull();
  });

  it("keeps the hero's own link, and the everyday hat when Mission Control keeps the window off the home page", async () => {
    const own = { ...hero(true), cta: { label: "Shop", href: "/collections/hats" } };
    render(await V2Home({ site: site({ look: "new_year", where: { home: false } }), sections: [own], page: "" }));
    expect(screen.getByRole("link", { name: "See the first piece" })).toHaveAttribute("href", "/collections/hats");
    expect(screen.queryByTestId("window")).toBeNull();
    expect(screen.getByTestId("hat")).toBeInTheDocument();
  });

  it("gives a hero without the hat the season's words and no window", async () => {
    render(await V2Home({ site: site({ look: "christmas" }), sections: [hero(false)], page: "" }));
    expect(screen.getByRole("heading", { level: 1, name: "The night before 2027" })).toBeInTheDocument();
    expect(screen.queryByTestId("window")).toBeNull();
  });
});
