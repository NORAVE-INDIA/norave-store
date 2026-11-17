import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fixtureProduct } from "@/test/fixtures";

import { ProductDetail } from "./product-detail";

import { BagProvider } from "@/features/bag/bag-provider";

/** Renders inside the bag, as the page frame does. */
const renderBag = (ui: React.ReactElement) => render(ui, { wrapper: BagProvider });

describe("ProductDetail outline", () => {
  it("has the name as the one H1 and the description under its own H2", () => {
    renderBag(<ProductDetail product={fixtureProduct({ description: "Full grain leather.\n\nHand finished." })} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const h2 = screen.getByRole("heading", { level: 2, name: "Description" });
    expect(h2).toHaveClass("sr-only");
    expect(screen.getByText("Hand finished.")).toBeInTheDocument();
  });

  it("has no description heading when there is no description", () => {
    renderBag(<ProductDetail product={fixtureProduct({ description: "" })} />);
    expect(screen.queryByRole("heading", { level: 2, name: "Description" })).toBeNull();
  });
});
