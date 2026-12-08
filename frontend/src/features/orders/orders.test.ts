import { describe, expect, it } from "vitest";

import { onJourney, orderLineSchema, orderStep, orderTab } from "@/lib/api/checkout";

import { buyAgainNote } from "./buy-again";
import { ticketState } from "./order-help";
import { matches } from "./orders-browser";
import { journeyHeadline, ledgerLine, paidBy, piecesText } from "./order-words";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const order = (over: Record<string, unknown> = {}) =>
  orderLineSchema.parse({
    number: "NRV-1042", status: "paid", total_paise: 849800, test: false, placed_at: "2026-12-01T05:12:00Z", pieces: 2, refund: "",
    items: [
      { name: "Cognac Western Boot", size: "UK 9", colour: "Cognac", quantity: 1 },
      { name: "Classic Leather Belt", size: "34", colour: "Brown", quantity: 1 },
    ],
    ...over,
  });

describe("the journey panel", () => {
  it("shows from paying until a day after delivery, never for a cancelled order", () => {
    expect(onJourney(order(), NOW)).toBe(true);
    expect(onJourney(order({ status: "shipped" }), NOW)).toBe(true);
    expect(onJourney(order({ status: "delivered", delivered_at: "2026-12-02T06:00:00Z" }), NOW)).toBe(true);
    expect(onJourney(order({ status: "delivered", delivered_at: "2026-11-30T06:00:00Z" }), NOW)).toBe(false);
    expect(onJourney(order({ status: "cancelled", refund: "processed" }), NOW)).toBe(false);
  });

  it("says where the order is in the shopper's terms", () => {
    expect(journeyHeadline(order(), NOW)).toBe("Confirmed, we are preparing it");
    expect(journeyHeadline(order({ cancel_requested_at: "2026-12-02T10:00:00Z" }), NOW)).toBe("Cancellation requested");
    expect(journeyHeadline(order({ status: "shipped", expected_by: "2026-12-04T12:00:00Z" }), NOW)).toBe("Arriving Friday 4 December");
    expect(journeyHeadline(order({ status: "delivered", delivered_at: "2026-12-02T06:00:00Z" }), NOW)).toBe("Delivered today");
  });
});

describe("the tabs and search", () => {
  it("puts paid and packed orders under Not dispatched yet, refunds under Cancelled", () => {
    expect(orderTab(order())).toBe("open");
    expect(orderTab(order({ status: "packed" }))).toBe("open");
    expect(orderTab(order({ status: "shipped" }))).toBe("");
    expect(orderTab(order({ status: "cancelled", refund: "pending" }))).toBe("cancelled");
  });

  it("finds an order by its number or a piece's name, in any case", () => {
    expect(matches(order(), "nrv-104")).toBe(true);
    expect(matches(order(), "belt")).toBe(true);
    expect(matches(order(), "hat")).toBe(false);
  });
});

describe("the words", () => {
  it("counts the steps and names the pieces", () => {
    expect(orderStep("shipped", "")).toBe(2);
    expect(orderStep("paid", "processed")).toBe(-1);
    expect(piecesText(order())).toBe("Cognac Western Boot and 1 more");
    expect(ledgerLine(order({ status: "cancelled", refund: "processed" }))).toBe("₹8,498 went back to the way you paid.");
    // A parcel that came back or was lost is refunded, never called cancelled (13b-3d).
    expect(ledgerLine(order({ status: "returned", refund: "pending" }))).toBe("₹8,498 is on its way back to the way you paid.");
    expect(journeyHeadline(order({ status: "returned", refund: "pending" }), Date.parse("2026-12-03T06:00:00Z"))).toBe("Refund on its way");
    expect(ledgerLine(order({ status: "delivered", delivered_at: "2026-11-19T06:00:00Z" }))).toBe("Delivered on 19 Nov 2026.");
  });

  it("says plainly when Buy again could not add every piece", () => {
    expect(buyAgainNote(2, 2)).toBe("");
    expect(buyAgainNote(1, 2)).toBe("1 of 2 pieces were added. The rest are not on sale just now.");
    expect(buyAgainNote(0, 1)).toMatch(/could not be added/);
    expect(buyAgainNote(0, 2)).toMatch(/could not be added/);
  });

  it("names how an order was paid, and nothing for a way it does not know", () => {
    expect(paidBy("upi")).toBe("UPI");
    expect(paidBy("netbanking")).toBe("Netbanking");
    expect(paidBy("crypto")).toBe("");
    expect(paidBy("")).toBe("");
  });
});

describe("help with this order", () => {
  it("names each ticket state in the shopper's words", () => {
    expect(ticketState({ state: "open" })).toBe("Waiting for our reply");
    expect(ticketState({ state: "answered" })).toBe("We replied");
    expect(ticketState({ state: "closed" })).toBe("Closed");
  });
});
