import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { OrderLine } from "@/lib/api/checkout";

import { CodesSection, KeptCodes } from "./codes-section";

const order = (over: Partial<OrderLine>): OrderLine => ({
  number: "NRV-1001", status: "paid", total_paise: 135000, test: false, placed_at: "2026-12-05T06:30:00Z", pieces: 1, refund: "",
  tracking_number: "", shipped_at: null, delivered_at: null, cancelled_at: null, expected_by: null, can_cancel: false,
  cancel_requested_at: null, items: [], code: "", discount_paise: 0, exchange_of: "", ...over,
});

// Phase 7, 7e3: Your codes lists the codes used, each with its order and saving; an undone order says its use does not count.
describe("Your codes", () => {
  it("says so when no code was used", () => {
    render(<CodesSection orders={[order({})]} />);
    expect(screen.getByText(/No codes used yet/)).toBeInTheDocument();
  });

  it("lists each code with its order, what it saved, and an undone order", () => {
    render(
      <CodesSection
        orders={[
          order({ number: "NRV-1003", code: "WELCOME10", discount_paise: 14900 }),
          order({ number: "NRV-1002" }),
          order({ number: "NRV-1001", code: "DIWALI-7KQ3MZP2", discount_paise: 20000, status: "cancelled" }),
        ]}
      />,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/orders/NRV-1003");
    expect(links[0]).toHaveTextContent("WELCOME10");
    expect(links[0]).toHaveTextContent("Saved ₹149");
    expect(links[1]).toHaveTextContent("The order was undone, so this use does not count");
  });

  it("lists a code kept for the shopper first, with what it gives and a way to shop with it", () => {
    render(
      <CodesSection
        orders={[order({})]}
        kept={[
          { code: "RIYA15", percent: 15, min_order_paise: 0, ends_at: "2026-12-31T18:29:00Z" },
          { code: "THANKS500", off_paise: 50000, min_order_paise: 250000, starts_at: "2027-01-01T04:30:00Z", ends_at: null },
          { code: "RIYAEACH", off_paise: 30000, min_order_paise: 0, ends_at: null, each: [{ name: "Belt", percent: 10 }, { name: "Hat", off_paise: 30000 }] },
        ]}
      />,
    );
    const kept = screen.getByRole("list", { name: "Kept for you" });
    expect(kept).toHaveTextContent("RIYA15");
    expect(kept).toHaveTextContent("Kept for you · 15% off · until 31 Dec 2026");
    expect(kept).toHaveTextContent("Kept for you · ₹500 off · on a bag of ₹2,500 or more · from 1 Jan 2027");
    expect(kept).toHaveTextContent("Kept for you · 10% off Belt, ₹300 off each Hat");
    expect(screen.getAllByRole("link", { name: "Shop with this code" })[0]).toHaveAttribute("href", "/shop?code=RIYA15");
    expect(screen.getByText(/No codes used yet/)).toBeInTheDocument();
  });

  it("leaves out the heading's words under its own Kept for you heading, on the Orders tab", () => {
    render(<KeptCodes titled kept={[{ code: "RIYA15", percent: 15, min_order_paise: 0, ends_at: null }]} />);
    const kept = screen.getByRole("list", { name: "Kept for you" });
    expect(kept).toHaveTextContent("RIYA1515% off");
    expect(kept).not.toHaveTextContent("Kept for you ·");
  });
});
