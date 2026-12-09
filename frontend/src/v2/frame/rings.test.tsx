import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CategoryRings, onBrowsingPage } from "./rings";

let path = "/";
let query = "";
vi.mock("next/navigation", () => ({ usePathname: () => path, useSearchParams: () => new URLSearchParams(query) }));

beforeEach(() => {
  path = "/";
  query = "";
});

const COVER = { alt: "Hats on a bench", width: 800, height: 1000, sources: [{ width: 800, src: "https://cdn.example/hats.webp" }] };
const HATS = { slug: "hats", name: "Cowboy hats", cover: COVER };
const BELTS = { slug: "belts", name: "Leather belts", cover: null };

describe("the collection rings show on the browsing pages only", () => {
  it.each([
    ["/", true],
    ["/shop", true],
    ["/shop/", true],
    ["/collections", true],
    ["/collections/hats", true],
    ["/products/ranch-hat", false],
    ["/shopping", false],
    ["/checkout", false],
    ["/account", false],
    ["/search", false],
  ])("%s → %s", (p, shown) => {
    expect(onBrowsingPage(p)).toBe(shown);
  });
});

describe("CategoryRings", () => {
  it("draws All, then each collection in Mission Control's order, and marks the one the shopper is in", () => {
    path = "/collections/hats";
    render(<CategoryRings collections={[HATS, BELTS]} />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["All", "/shop"],
      ["Cowboy hats", "/collections/hats"],
      ["Leather belts", "/collections/belts"],
    ]);
    expect(screen.getByRole("link", { name: "Cowboy hats" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
  });

  it("marks no ring on Offers, which is not any one collection", () => {
    path = "/shop";
    query = "offers=1";
    render(<CategoryRings collections={[HATS]} />);
    expect(screen.getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
  });

  it("shows nothing when there are no collections, or away from the browsing pages", () => {
    path = "/";
    const { container, rerender } = render(<CategoryRings collections={[]} />);
    expect(container).toBeEmptyDOMElement();
    path = "/products/ranch-hat";
    rerender(<CategoryRings collections={[HATS]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
