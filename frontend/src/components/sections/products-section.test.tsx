import { render as plain, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import type { ProductCard } from "@/lib/api/products";
import type { SectionOf } from "@/lib/api/sections";

import { DEFAULT_SHOWN, ProductsSection } from "./products-section";

/** Cards carry the heart, which reads saved pieces through the page's query cache, as in the page frame. */
const render = (ui: React.ReactElement) => plain(ui, { wrapper: BagProvider });

const card = (i: number): ProductCard => ({
  slug: `piece-${i}`,
  name: `Piece ${i}`,
  price_paise: 149900,
  mrp_paise: null,
  image: null,
  hover_image: null,
  stock: "in_stock",
  sell_state: "notify",
});
const cards = (n: number) => Array.from({ length: n }, (_, i) => card(i + 1));
const section = (over: Partial<SectionOf<"products">> = {}): SectionOf<"products"> => ({ id: "s", type: "products", heading: "", layout: "grid", view_all: "", ...over });
const pieceLinks = () => screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/products/"));

describe("ProductsSection", () => {
  it("shows the default number of pieces and a View all link to the shop page when there are more", () => {
    render(<ProductsSection section={section()} products={cards(DEFAULT_SHOWN + 3)} />);
    expect(pieceLinks()).toHaveLength(DEFAULT_SHOWN);
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute("href", "/shop");
  });

  it("follows the count and link words from Mission Control", () => {
    render(<ProductsSection section={section({ count: 4, view_all: "Every piece" })} products={cards(6)} />);
    expect(pieceLinks()).toHaveLength(4);
    expect(screen.getByRole("link", { name: "Every piece" })).toBeInTheDocument();
  });

  it("keeps the link when a full page loaded, even after the featured piece was taken out", () => {
    render(<ProductsSection section={section({ count: 24 })} products={cards(23)} fullPage />);
    expect(pieceLinks()).toHaveLength(23);
    expect(screen.getByRole("link", { name: "View all" })).toBeInTheDocument();
  });

  it("leaves the link out when every piece already shows", () => {
    render(<ProductsSection section={section({ count: 12 })} products={cards(5)} />);
    expect(pieceLinks()).toHaveLength(5);
    expect(screen.queryByRole("link", { name: "View all" })).toBeNull();
  });
});
