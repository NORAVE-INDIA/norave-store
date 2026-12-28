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
  SeasonWindow: ({ piece, children }: { piece?: { slug: string } | null; children: React.ReactNode }) => <div data-testid="window" data-piece={piece?.slug}>{children}</div>,
  SeasonHat: () => <div data-testid="season-hat" />,
}));
vi.mock("@/components/sections/section-list", () => ({ SectionList: () => <div data-testid="sections" />, featuredCards: async () => new Map() }));
const cutout = vi.hoisted(() => vi.fn());
const product = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/products-load", () => ({ loadProducts: async () => [], loadCutout: cutout, loadProduct: product }));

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
  const site = (season: object = {}) => ({ frame: FRAME_WORDS, notify: {}, women: { state: "off" }, season: seasonSchema.parse(season) }) as unknown as Site;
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

  it("stands the piece picked in Mission Control in the window, and the house hat when it has no see-through photo", async () => {
    cutout.mockResolvedValueOnce({ name: "Black Belt", image: {} }).mockResolvedValueOnce(null);
    const { unmount } = render(await V2Home({ site: site({ look: "christmas", ledge: "black-belt" }), sections: [hero(true)], page: "" }));
    expect(cutout).toHaveBeenCalledWith("black-belt");
    expect(screen.getByTestId("window")).toHaveAttribute("data-piece", "black-belt");
    unmount();
    render(await V2Home({ site: site({ look: "christmas", ledge: "black-belt" }), sections: [hero(true)], page: "" }));
    expect(screen.getByTestId("window")).not.toHaveAttribute("data-piece");
    // the everyday store never asks for it
    await V2Home({ site: site({ look: "off", ledge: "black-belt" }), sections: [hero(true)], page: "" });
    expect(cutout).toHaveBeenCalledTimes(2);
  });

  it("opens the midnight piece from the New Year's button when it is on the store, and never from Christmas's (W5)", async () => {
    const midnight = { on: true, product: "black-croc-leather-belt" };
    const dates = { christmas: { from: "2026-12-19T18:30:00Z", to: "2026-12-31T18:29:00Z" }, new_year: { from: "2026-12-31T18:30:00Z", to: "2027-01-10T18:29:00Z" } };
    product.mockResolvedValue({ state: "ready", product: {} });
    const { unmount } = render(await V2Home({ site: site({ look: "new_year", midnight }), sections: [hero(true)], page: "" }));
    expect(product).toHaveBeenCalledWith("black-croc-leather-belt");
    expect(screen.getByRole("link", { name: "See the first piece" })).toHaveAttribute("href", "/products/black-croc-leather-belt");
    unmount();
    // Gone from the store: the button keeps the home page's own link.
    product.mockResolvedValue({ state: "missing" });
    const gone = render(await V2Home({ site: site({ look: "new_year", midnight }), sections: [hero(true)], page: "" }));
    expect(screen.getByRole("link", { name: "See the first piece" })).toHaveAttribute("href", "/shop");
    gone.unmount();
    // Switched off, or a season that never reaches the New Year: it is not even asked for.
    product.mockClear();
    await V2Home({ site: site({ look: "new_year", midnight: { on: false, product: "black-croc-leather-belt" } }), sections: [hero(true)], page: "" });
    await V2Home({ site: site({ look: "christmas", midnight }), sections: [hero(true)], page: "" });
    expect(product).not.toHaveBeenCalled();
    // By dates both looks' words are drawn, and only the New Year's button opens the piece.
    product.mockResolvedValue({ state: "ready", product: {} });
    render(await V2Home({ site: site({ look: "dates", ...dates, midnight }), sections: [hero(true)], page: "" }));
    expect(product).toHaveBeenCalledTimes(1);
  });

  it("gives a hero without the hat the season's words and no window", async () => {
    render(await V2Home({ site: site({ look: "christmas" }), sections: [hero(false)], page: "" }));
    expect(screen.getByRole("heading", { level: 1, name: "The Night Before 2027" })).toBeInTheDocument();
    expect(screen.queryByTestId("window")).toBeNull();
  });
});
