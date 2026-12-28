import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { SearchState } from "@/features/search/search-results";

import { Results } from "./results";

vi.mock("@/components/shared/product-image", () => ({ ProductImage: () => <span /> }));

const empty = { query: "I want to buy a", products: [], collections: [], stories: [], total: 0, corrected: "", other_side: 0, other_products: [] };
const show = (search: SearchState, listening = false) =>
  render(<Results search={search} query="I want to buy a cowboy hat" onOpen={vi.fn()} onSeeAll={vi.fn()} listening={listening} />);

// Owner, 11 Dec 2026: "I want to buy a cowboy hat" showed no results for a second, then the hat.
describe("Results", () => {
  it("shows the rows' shape, never an empty line, while the next answer loads over an empty one", () => {
    show({ status: "loading", result: empty } as SearchState);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("list", { name: "Searching" })).toBeInTheDocument();
  });

  it("waits for the shopper to stop speaking before saying nothing matches", () => {
    const { unmount } = show({ status: "done", result: empty } as SearchState, true);
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    show({ status: "done", result: empty } as SearchState);
    expect(screen.getByRole("status").textContent).toMatch(/^Nothing matches/);
  });

  it("says what the search is doing while a finished voice search is read, never what half the sentence found", () => {
    const half = { query: "I want to buy a", products: [{ slug: "belt", name: "Classic Leather Belt", image: null, price_paise: 149900, mrp_paise: null, sell_state: "ready", stock: 3 }], collections: [], total: 1, other_side: 0, other_products: [] };
    render(<Results search={{ status: "loading", result: half } as unknown as SearchState} query="I want to buy a cowboy hat" onOpen={vi.fn()} onSeeAll={vi.fn()} reading />);
    expect(screen.queryByText("Classic Leather Belt")).toBeNull();
    expect(screen.getByText("Reading your words")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Searching" })).toBeInTheDocument();
  });

  it("says which words the answer is for when the shopper's own found nothing", () => {
    const belt = { slug: "belt", name: "Classic Leather Belt", image: null, price_paise: 149900, mrp_paise: null, sell_state: "ready", stock: 3 };
    show({ status: "done", result: { ...empty, query: "blak belt", corrected: "black belt", products: [belt], total: 1 } } as unknown as SearchState);
    expect(screen.getByRole("status")).toHaveTextContent("Nothing for “blak belt”, so here is “black belt”.");
  });
});
