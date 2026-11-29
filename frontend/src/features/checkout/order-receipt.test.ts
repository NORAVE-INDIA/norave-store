import { describe, expect, it } from "vitest";

import type { OrderPage } from "@/lib/api/checkout";

import { receiptLines } from "./order-receipt";

const order = {
  number: "NRV-1042", status: "paid", total_paise: 299800, test: false, placed_at: "2026-11-29T10:00:00Z", pieces: 2, refund: "",
  subtotal_paise: 299800, delivery_paise: 0,
  lines: [{ name: "Chelsea Boot", size: "UK 9", colour: "Black", quantity: 2, price_paise: 149900, total_paise: 299800, preorder: false, piece_numbers: [], promise: "" }],
  courier: "", tracking_number: "", tracking_url: "", shipped_at: null, delivered_at: null,
} satisfies OrderPage;

describe("receiptLines", () => {
  it("prints the order: brand, number, each piece with its size, free delivery and the total", () => {
    const lines = receiptLines(order, "NORAVÉ", "The House of Western Couture");
    expect(lines.slice(0, 2)).toEqual(["%", "# NORAVÉ"]);
    expect(lines).toContain("@ The House of Western Couture");
    expect(lines).toContain("Order | NRV-1042");
    expect(lines).toContain("Chelsea Boot | ₹2,998");
    expect(lines).toContain("  UK 9, Black, 2 x ₹1,499");
    expect(lines).toContain("Delivery | Free");
    expect(lines).toContain("* Total | ₹2,998");
    expect(lines).toContain("Subtotal | ₹2,998");
  });
});
