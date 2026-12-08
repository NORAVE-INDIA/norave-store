import { describe, expect, it } from "vitest";

import type { OrderPage } from "@/lib/api/checkout";

import { nextLine } from "./order-view";

const order = (status: string, refund: string) => ({ status, refund }) as OrderPage;

describe("what happens next on the order page", () => {
  it("never calls an order that came back or was lost cancelled (13b-3d)", () => {
    expect(nextLine(order("returned", "pending"))).toBe("Your money is on its way back to the way you paid. Banks usually show it within 5 to 7 working days.");
    expect(nextLine(order("returned", "processed"))).toMatch(/^Your money has been sent back/);
    expect(nextLine(order("cancelled", "pending"))).toMatch(/^This order is cancelled/);
  });
});
