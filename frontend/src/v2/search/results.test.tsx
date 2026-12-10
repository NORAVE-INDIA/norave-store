import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { SearchState } from "@/features/search/search-results";

import { Results } from "./results";

vi.mock("@/components/shared/product-image", () => ({ ProductImage: () => <span /> }));

const empty = { query: "I want to buy a", products: [], collections: [], total: 0 };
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
});
