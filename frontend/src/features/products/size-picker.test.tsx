import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { fixtureProduct } from "@/test/fixtures";

import { ProductPurchase } from "./product-purchase";

describe("size picker in the purchase block", () => {
  it("disables sold out sizes but still announces them", () => {
    render(<ProductPurchase product={fixtureProduct()} />);
    const soldOut = screen.getByRole("radio", { name: "36, sold out" });
    expect(soldOut).toBeDisabled();
  });
  it("starts on the first size in stock", () => {
    render(<ProductPurchase product={fixtureProduct()} />);
    expect(screen.getByRole("radio", { name: "32" })).toBeChecked();
    expect(screen.getByText("Rs 3,499")).toBeInTheDocument();
  });
  it("updates the price and shows how many are left", async () => {
    render(<ProductPurchase product={fixtureProduct()} />);
    await userEvent.click(screen.getByRole("radio", { name: "34" }));
    expect(screen.getByText("Rs 3,599")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left")).toBeInTheDocument();
  });
  it("shows Sold out and no selection when every size is gone", () => {
    const p = fixtureProduct({ stock: "sold_out", variants: fixtureProduct().variants.map((v) => ({ ...v, stock: "sold_out" as const, left: null })) });
    render(<ProductPurchase product={p} />);
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });
});
