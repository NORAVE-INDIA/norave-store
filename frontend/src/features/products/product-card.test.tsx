import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fixtureCard } from "@/test/fixtures";

import { ProductCard } from "./product-card";
import { ProductGrid } from "./product-grid";

describe("ProductCard", () => {
  it("shows the price, a struck MRP and the saving", () => {
    render(<ul><ProductCard card={fixtureCard()} /></ul>);
    expect(screen.getByText("Rs 3,499")).toBeInTheDocument();
    expect(screen.getByText("Rs 3,999").tagName).toBe("S");
    expect(screen.getByText("Save Rs 500")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/products/test-belt");
  });
  it("shows no strike when there is no MRP", () => {
    render(<ul><ProductCard card={fixtureCard({ mrp_paise: null })} /></ul>);
    expect(screen.queryByText("Rs 3,999")).toBeNull();
  });
  it("says Sold out and Only a few left in words", () => {
    const { rerender } = render(<ul><ProductCard card={fixtureCard({ stock: "sold_out" })} /></ul>);
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    rerender(<ul><ProductCard card={fixtureCard({ stock: "low" })} /></ul>);
    expect(screen.getByText("Only a few left")).toBeInTheDocument();
  });
});

describe("ProductGrid", () => {
  it("renders nothing when there are no products", () => {
    const { container } = render(<ProductGrid products={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
