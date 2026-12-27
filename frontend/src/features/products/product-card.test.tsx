import { render as plain, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { fixtureCard } from "@/test/fixtures";

import { ProductCard } from "./product-card";
import { ProductGrid } from "./product-grid";

/** Cards carry the heart, which reads saved pieces through the page's query cache, as in the page frame. */
const render = (ui: React.ReactElement) => plain(ui, { wrapper: BagProvider });

describe("ProductCard", () => {
  it("shows the price, a struck MRP and the saving", () => {
    render(<ul><ProductCard card={fixtureCard()} /></ul>);
    expect(screen.getByText("₹3,499")).toBeInTheDocument();
    expect(screen.getByText("₹3,999").tagName).toBe("S");
    expect(screen.getByText("Save ₹500")).toBeInTheDocument();
    expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "/products/test-belt");
    // Signed out, the heart asks to sign in and comes back saving the piece.
    expect(screen.getByRole("link", { name: /^Sign in to save/ })).toHaveAttribute("href", expect.stringContaining("save%3Dtest-belt"));
  });
  it("shows no strike when there is no MRP", () => {
    render(<ul><ProductCard card={fixtureCard({ mrp_paise: null })} /></ul>);
    expect(screen.queryByText("₹3,999")).toBeNull();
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
  it("does not load the second photo on a touch screen, where nothing shows it", () => {
    const { container } = render(<ProductGrid products={[fixtureCard({ hover_image: fixtureCard().image })]} />);
    const [first, second] = container.querySelectorAll("img");
    expect(first).not.toHaveClass("[@media(hover:none)]:hidden");
    expect(second).toHaveClass("[@media(hover:none)]:hidden");
  });
  it("preloads no card photo, since the grid sits below the opening of the home page", () => {
    const { container } = render(<ProductGrid products={[fixtureCard({ slug: "a" }), fixtureCard({ slug: "b" }), fixtureCard({ slug: "c" })]} />);
    const imgs = [...container.querySelectorAll("img")];
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(img.getAttribute("fetchpriority")).not.toBe("high");
      expect(img.getAttribute("loading")).toBe("lazy");
    }
  });
});
