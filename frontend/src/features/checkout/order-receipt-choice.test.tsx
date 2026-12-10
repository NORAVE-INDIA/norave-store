import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { orderPageSchema } from "@/lib/api/checkout";

import { OrderReceipt } from "./order-receipt";

const order = orderPageSchema.parse({
  number: "NRV-1042", status: "paid", total_paise: 149900, test: false, placed_at: "2026-11-29T10:00:00Z", pieces: 1, refund: "",
  subtotal_paise: 149900, delivery_paise: 0,
  lines: [{ name: "Chelsea Boot", size: "UK 9", colour: "Black", quantity: 1, price_paise: 149900, total_paise: 149900, preorder: false, piece_numbers: [], promise: "" }],
  tracking_number: "", shipped_at: null, delivered_at: null,
});

describe("Order confirmed's receipt", () => {
  it("asks first, prints only on yes, and after Not now keeps a way to print it", async () => {
    render(<OrderReceipt order={order} brand="NORAVÉ" tagline="" />);
    expect(screen.getByRole("heading", { name: "May we print your receipt?" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Receipt for order NRV-1042" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Not now, thank you" }));
    fireEvent.click(await screen.findByRole("button", { name: "Print it now" }));
    expect(await screen.findByRole("group", { name: "Receipt for order NRV-1042" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "TEAR, keep a copy" })).toBeInTheDocument();
  });
});
