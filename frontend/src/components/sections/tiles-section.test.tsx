import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CollectionCard } from "@/lib/api/collections";

import { TilesSection } from "./tiles-section";

const cover = { alt: "", width: 800, height: 1000, sources: [{ width: 800, src: "https://media.example.test/c.webp" }] };
const card = (slug: string, name: string, withCover: boolean): CollectionCard => ({ slug, name, description: "", cover: withCover ? cover : null, count: 3 });

describe("TilesSection", () => {
  it("shows a tile for each category with a cover, in order, under the heading", () => {
    render(<TilesSection section={{ id: "t", type: "tiles", heading: "Shop by category", view_all: "" }} collections={[card("hats", "Hats", true), card("belts", "Belts", false), card("boots", "Boots", true)]} />);
    expect(screen.getByRole("heading", { level: 2, name: "Shop by category" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Hats", "Boots"]);
    expect(screen.getByRole("link", { name: /Hats/ })).toHaveAttribute("href", "/collections/hats");
    expect(screen.getByRole("link", { name: "Shop all" })).toHaveAttribute("href", "/shop");
  });

  it("sizes the wide grid to the number of categories, so two sit centred", () => {
    render(<TilesSection section={{ id: "t", type: "tiles", heading: "", view_all: "" }} collections={[card("hats", "Hats", true), card("boots", "Boots", true)]} />);
    const grid = screen.getByRole("list");
    expect(grid.className).toContain("lg:max-w-3xl");
    expect(grid.className).not.toContain("lg:grid-cols-4");
  });

  it("shows nothing when no category has a cover", () => {
    const { container } = render(<TilesSection section={{ id: "t", type: "tiles", heading: "Shop by category", view_all: "" }} collections={[card("belts", "Belts", false)]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
