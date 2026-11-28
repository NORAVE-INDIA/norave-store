import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ProductCard } from "@/lib/api/products";

import { FEATURED_BUTTON, FeaturedProduct } from "./featured-product";

const card: ProductCard = {
  slug: "ranch-hat",
  name: "Ranch Hat",
  price_paise: 149900,
  mrp_paise: null,
  image: { alt: "", width: 800, height: 1000, sources: [{ width: 800, src: "https://media.example.test/h.webp" }] },
  hover_image: null,
  stock: "in_stock",
  sell_state: "notify",
};

describe("FeaturedProduct", () => {
  it("names its button, with the store's words when Mission Control sets none", () => {
    const { rerender } = render(<FeaturedProduct card={card} />);
    expect(screen.getByRole("link", { name: new RegExp(FEATURED_BUTTON) })).toHaveAttribute("href", "/products/ranch-hat");
    rerender(<FeaturedProduct card={card} button="See the hat" />);
    expect(screen.getByText("See the hat")).toBeInTheDocument();
  });
});
