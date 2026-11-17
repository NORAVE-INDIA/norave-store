import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_QUERY } from "@/lib/api/collection-query";

import { FilterPanel } from "./collection-filters";

const facets = { sizes: ["M"], colours: ["Tan"] };
const panel = (showInStock?: boolean) =>
  render(<FilterPanel facets={facets} query={DEFAULT_QUERY} onChange={vi.fn()} onClear={vi.fn()} showInStock={showInStock} />);

describe("FilterPanel, In stock only", () => {
  it("is offered on a collection with pieces to buy", () => {
    panel();
    expect(screen.getByRole("checkbox", { name: "In stock only" })).toBeInTheDocument();
  });

  it("is left out on a collection that can only be joined", () => {
    panel(false);
    expect(screen.queryByRole("checkbox", { name: "In stock only" })).toBeNull();
    expect(screen.getByRole("button", { name: "M" })).toBeInTheDocument();
  });
});
