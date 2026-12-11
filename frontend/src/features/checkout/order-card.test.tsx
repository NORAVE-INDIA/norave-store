import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PlanLine, Summary } from "@/lib/api/checkout";

import { PlanSum } from "./order-card";

const line = (name: string, quantity: number, total: number) => ({ slug: name, name, size: "M", colour: "", quantity, total_paise: total, discount_paise: 0 }) as unknown as PlanLine;
const plan = (lines: PlanLine[], code = "", discount = 0) =>
  ({ lines, left_out: 0, subtotal_paise: 0, discount_paise: discount, total_paise: 0, code, code_tried: code, code_problem: "" }) as Summary["plan"];
const rows = () => screen.getAllByRole("paragraph").map((p) => p.textContent);

describe("PlanSum, how the total is made in the phone bar", () => {
  it("lists each piece with its price, then delivery", () => {
    render(<PlanSum plan={plan([line("Classic Leather Belt", 1, 149900), line("Cognac Western Boot", 2, 299800)])} />);
    expect(rows()).toEqual(["Classic Leather Belt, M₹1,499", "Cognac Western Boot, M × 2₹2,998", "DeliveryComplimentary"]);
  });

  it("gathers the pieces past the first two in one line, and shows a code's saving", () => {
    render(<PlanSum plan={plan([line("A", 1, 100000), line("B", 1, 100000), line("C", 2, 200000), line("D", 1, 50000)], "WELCOME", 20000)} />);
    expect(rows()).toEqual(["A, M₹1,000", "B, M₹1,000", "3 more pieces₹2,500", expect.stringMatching(/^Code WELCOME.*₹200/), "DeliveryComplimentary"]);
  });
});
