import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ForYou } from "./for-you";

const found = vi.hoisted(() => ({ state: { status: "idle", result: null } as unknown, asked: [] as string[] }));
vi.mock("@/features/search/use-search", () => ({
  useSearch: (text: string) => {
    found.asked.push(text);
    return found.state;
  },
}));
vi.mock("../kit/product-card", () => ({
  ProductCard: ({ card }: { card: { name: string } }) => <li>{card.name}</li>,
  ProductCardSkeleton: () => <li>loading piece</li>,
}));

const KEY = "norave.recent-searches";
const piece = (name: string) => ({ slug: name.toLowerCase().replaceAll(" ", "-"), name });

beforeEach(() => {
  localStorage.clear();
  found.asked = [];
  found.state = { status: "idle", result: null };
});

describe("ForYou, the search page before any words", () => {
  it("shows nothing on a first visit", () => {
    const { container } = render(<ForYou />);
    expect(container).toBeEmptyDOMElement();
  });

  it("offers the recent searches again and pieces from the last one", () => {
    localStorage.setItem(KEY, JSON.stringify(["belt", "felt hat"]));
    found.state = { status: "done", result: { products: ["Classic Leather Belt", "Belt Gift Set", "A", "B", "C"].map(piece), collections: [], total: 5 } };
    render(<ForYou />);
    expect(screen.getByRole("link", { name: "felt hat" })).toHaveAttribute("href", "/search?q=felt%20hat");
    expect(found.asked).toContain("belt");
    expect(screen.getByRole("heading", { name: "From your search for “belt”" })).toBeInTheDocument();
    // One row on a computer, two on a phone.
    expect(screen.getAllByRole("listitem").filter((li) => !li.querySelector("a"))).toHaveLength(4);
  });

  it("leaves the pieces out when the last search finds none, and keeps the recent searches", () => {
    localStorage.setItem(KEY, JSON.stringify(["zzz"]));
    found.state = { status: "done", result: { products: [], collections: [], total: 0 } };
    render(<ForYou />);
    expect(screen.getByRole("link", { name: "zzz" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /From your search/ })).toBeNull();
  });

  it("holds the pieces' place while they load", () => {
    localStorage.setItem(KEY, JSON.stringify(["boot"]));
    found.state = { status: "loading", result: null };
    render(<ForYou />);
    expect(screen.getAllByText("loading piece")).toHaveLength(4);
  });
});
