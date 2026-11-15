import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { fixtureProduct } from "@/test/fixtures";

import { ProductPurchase } from "./product-purchase";

import { BagProvider } from "@/features/bag/bag-provider";

/** Renders inside the bag, as the page frame does. */
const renderBag = (ui: React.ReactElement) => render(ui, { wrapper: BagProvider });

describe("size picker in the purchase block", () => {
  it("disables sold out sizes but still announces them", () => {
    renderBag(<ProductPurchase product={fixtureProduct()} />);
    const soldOut = screen.getByRole("radio", { name: "36, sold out" });
    expect(soldOut).toBeDisabled();
  });
  it("starts on the first size in stock", () => {
    renderBag(<ProductPurchase product={fixtureProduct()} />);
    expect(screen.getByRole("radio", { name: "32" })).toBeChecked();
    expect(screen.getByText("₹3,499")).toBeInTheDocument();
  });
  it("updates the price and shows how many are left", async () => {
    renderBag(<ProductPurchase product={fixtureProduct()} />);
    await userEvent.click(screen.getByRole("radio", { name: "34" }));
    expect(screen.getByText("₹3,599")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left")).toBeInTheDocument();
  });
  it("shows Sold out and no selection when every size is gone", () => {
    const p = fixtureProduct({ stock: "sold_out", variants: fixtureProduct().variants.map((v) => ({ ...v, stock: "sold_out" as const, left: null })) });
    renderBag(<ProductPurchase product={p} />);
    // The stock line says Sold out, and so does the button, which cannot be pressed.
    expect(screen.getAllByText("Sold out")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });
});

describe("selling state in the purchase block", () => {
  const notify = <p>JOIN BLOCK</p>;
  it("Notify me shows the join, no stock line, and every size can be picked", () => {
    const p = fixtureProduct({ sell_state: "notify" });
    renderBag(<ProductPurchase product={p} notifySlot={notify} />);
    expect(screen.getByText("JOIN BLOCK")).toBeInTheDocument();
    expect(screen.queryByText("In stock")).toBeNull();
    expect(screen.queryByText("Only 2 left")).toBeNull();
    expect(screen.getByRole("radio", { name: "36" })).toBeEnabled();
    expect(screen.getByText("₹3,499")).toBeInTheDocument();
  });
  it("Notify me starts on the first size even when every size has no stock", () => {
    const p = fixtureProduct({ sell_state: "notify", variants: fixtureProduct().variants.map((v) => ({ ...v, stock: "sold_out" as const })) });
    renderBag(<ProductPurchase product={p} notifySlot={notify} />);
    expect(screen.getByRole("radio", { name: "32" })).toBeChecked();
  });
  it("Pre-order shows a quiet line and Add to bag, with no join and no stock line", () => {
    renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "preorder" })} notifySlot={notify} />);
    expect(screen.getByText("Pre-order")).toBeInTheDocument();
    expect(screen.queryByText("JOIN BLOCK")).toBeNull();
    expect(screen.getByRole("button", { name: "Add to bag" })).toBeEnabled();
    expect(screen.queryByText("In stock")).toBeNull();
  });
  it("Ready to ship shows the stock line and no join", () => {
    renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "ready" })} notifySlot={notify} />);
    expect(screen.getByText("In stock")).toBeInTheDocument();
    expect(screen.queryByText("JOIN BLOCK")).toBeNull();
  });
});
