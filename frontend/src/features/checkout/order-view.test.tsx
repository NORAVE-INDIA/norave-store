import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { type OrderPage, orderPageSchema } from "@/lib/api/checkout";

import { nextLine, OrderStatus, OrderView } from "./order-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/features/bag/bag-provider", () => ({ useBagActions: () => ({ add: vi.fn() }) }));

const order = (status: string, refund: string) => ({ status, refund }) as OrderPage;

describe("what happens next on the order page", () => {
  it("never calls an order that came back or was lost cancelled (13b-3d)", () => {
    expect(nextLine(order("returned", "pending"))).toBe("Your money is on its way back to the way you paid. Banks usually show it within 5 to 7 working days.");
    expect(nextLine(order("returned", "processed"))).toMatch(/^Your money has been sent back/);
    expect(nextLine(order("cancelled", "pending"))).toMatch(/^This order is cancelled/);
  });
});

const full = (over: Record<string, unknown> = {}) =>
  orderPageSchema.parse({
    number: "NRV-1848", status: "delivered", total_paise: 149900, test: false, placed_at: "2026-12-08T09:05:00Z", pieces: 1, refund: "",
    delivered_at: "2026-12-10T06:30:00Z", subtotal_paise: 149900, delivery_paise: 0, payment_method: "upi", invoice_number: "NRV/26-27/0007",
    lines: [{ name: "Classic Leather Belt", size: "34", colour: "Brown", quantity: 1, price_paise: 149900, total_paise: 149900, preorder: false, piece_numbers: [], promise: "", variant_id: "v-1", slug: "classic-leather-belt", buyable: true }],
    address: { name: "Test Shopper", line1: "12 Test Lane", line2: "", landmark: "", city: "Delhi", state: "Delhi", pincode: "110001" },
    tickets: [],
    ...over,
  });

describe("one order (19h)", () => {
  it("gives the new store the order summary in full and the owner's help and Buy again under the steps", () => {
    render(<OrderView order={full()} v2 />);
    expect(screen.getByRole("heading", { name: "Order summary" })).toBeInTheDocument();
    expect(screen.getByText("NRV-1848")).toBeInTheDocument();
    expect(screen.getByText("8 Dec 2026, 2:35 PM")).toBeInTheDocument();
    expect(screen.getByText("10 Dec 2026, 12:00 PM")).toBeInTheDocument();
    expect(screen.getByText("UPI")).toBeInTheDocument();
    expect(screen.getByText("Total paid")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get help with this order" })).toHaveAttribute("href", "#help");
    // Buy again works under the steps, once: no second Buy again further down.
    expect(screen.getAllByRole("button", { name: "Buy again" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Download invoice" })).toHaveAttribute("href", "/orders/NRV-1848/invoice");
  });

  it("keeps today's store as it was", () => {
    render(<OrderView order={full()} />);
    expect(screen.queryByRole("heading", { name: "Order summary" })).toBeNull();
    expect(screen.queryByText("UPI")).toBeNull();
    expect(screen.queryByText("8 Dec 2026, 2:35 PM")).toBeNull();
    expect(screen.queryByRole("link", { name: "Get help with this order" })).toBeNull();
  });

  it("offers Buy again only once the order has arrived, and Order confirmed shows no buttons", () => {
    const { unmount } = render(<OrderView order={full({ status: "paid", delivered_at: undefined })} v2 />);
    expect(screen.queryByRole("button", { name: "Buy again" })).toBeNull();
    expect(screen.getByRole("link", { name: "Get help with this order" })).toBeInTheDocument();
    unmount();
    render(<OrderStatus order={full({ status: "paid", delivered_at: undefined })} v2 actions={false} />);
    expect(screen.queryByRole("button", { name: "Buy again" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Get help with this order" })).toBeNull();
  });

  it("never gives the owner's buttons to Track your order, which has no address", () => {
    render(<OrderView order={full({ address: undefined, payment_method: "" })} v2 />);
    expect(screen.queryByRole("link", { name: "Get help with this order" })).toBeNull();
    expect(screen.queryByText("Paid by")).toBeNull();
  });
});

describe("an exchange order (5b5)", () => {
  it("names the first order and says there is nothing to pay", () => {
    render(<OrderView order={full({ number: "NRV-1849", total_paise: 0, discount_paise: 149900, exchange_of: "NRV-1848", payment_method: "", invoice_number: undefined })} v2 />);
    expect(screen.getByRole("link", { name: "NRV-1848" })).toHaveAttribute("href", "/orders/NRV-1848");
    expect(screen.getByText("Covered by your return")).toBeInTheDocument();
    expect(screen.getByText("To pay")).toBeInTheDocument();
    expect(screen.getByText("Nothing")).toBeInTheDocument();
    expect(screen.queryByText("Total paid")).toBeNull();
  });
});

describe("a gift (U7)", () => {
  it("shows its buyer the gift, the note and every price", () => {
    render(<OrderView order={full({ gift: true, gift_note: "Happy birthday, Riya." })} v2 />);
    expect(screen.getByText("Gift")).toBeInTheDocument();
    expect(screen.getByText("Happy birthday, Riya.")).toBeInTheDocument();
    expect(screen.getByText("Total paid")).toBeInTheDocument();
    expect(screen.getAllByText("₹1,499").length).toBeGreaterThan(0);
  });

  it("leaves every price out of its tracking page, so the link can be passed on", () => {
    render(<OrderView order={full({ gift: true, address: undefined, payment_method: "", total_paise: 0, subtotal_paise: 0 })} v2 />);
    expect(screen.getByText("Gift")).toBeInTheDocument();
    expect(screen.queryByText("Total paid")).toBeNull();
    expect(screen.queryByText("Subtotal")).toBeNull();
    expect(screen.queryByText(/₹/)).toBeNull();
  });

  it("keeps the prices on the tracking page of an order that is not a gift", () => {
    render(<OrderView order={full({ address: undefined, payment_method: "" })} v2 />);
    expect(screen.queryByText("Gift")).toBeNull();
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
  });
});
